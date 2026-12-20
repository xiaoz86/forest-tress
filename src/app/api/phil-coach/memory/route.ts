import { NextRequest, NextResponse } from 'next/server';
import { isProfileComplete } from '@/lib/memberTrust';
import type { NodeCard } from '@/lib/supabase';
import { getAuthenticatedMemberId } from '@/lib/session';
import { getLocale } from '@/lib/locale';
import { loadAccess } from '@/lib/philCoachAccess';
import { createChatCompletion } from '@/lib/llm';
import { PROFILE_PATH, normalizePhilProfileName } from '@/lib/philCoach';
import {
  MAX_MEMORIES_PER_NODE,
  MAX_MEMORY_CONTENT,
  memoryClient,
} from '@/lib/philCoachMemory';
import { parseMemoryTakeaway, serializeMemoryTakeaway } from '@/lib/philCoachPrompts';

export const runtime = 'nodejs';

async function requireMember(): Promise<string | null> {
  const id = await getAuthenticatedMemberId();
  return id ? id : null;
}

/** GET /api/phil-coach/memory —— 列出自己留住的记忆；登录态单独由 /api/session 判断。 */
export async function GET() {
  const memberId = await requireMember();
  if (!memberId) return NextResponse.json({ error: 'not-logged-in' }, { status: 401 });
  const sb = memoryClient();
  if (!sb) return NextResponse.json({ error: 'not-configured' }, { status: 500 });

  const [{ data, error }, { data: node }, access] = await Promise.all([
    sb
      .from('phil_coach_memories')
      .select('id, content, takeaway, path_id, created_at')
      .eq('node_id', memberId)
      .order('created_at', { ascending: false })
      .limit(MAX_MEMORIES_PER_NODE),
    sb.from('node_cards').select('name, doing, topics, email').eq('id', memberId).maybeSingle(),
    // 免费期：页面不常驻显示，只用来在回到页面时判断续期通过了没有；读不到就是 null
    loadAccess(sb, memberId),
  ]);
  if (error) return NextResponse.json({ error: 'query-failed' }, { status: 500 });
  const hasProfile = (data ?? []).some(memory => memory.path_id === PROFILE_PATH);
  const profileName = hasProfile ? normalizePhilProfileName(node?.name) : '';
  // 卡片填完了没有：轻两步建出来的卡只有称呼和邮箱，对话界面据此决定
  // 要不要在收尾处出那句「把节点卡填完」的邀请
  return NextResponse.json({
    memories: data ?? [],
    profileName,
    memberId,
    profileComplete: isProfileComplete(node as NodeCard | null),
    access,
  });
}

type SaveBody = {
  pathId?: unknown;
  messages?: unknown;
};

/** POST /api/phil-coach/memory —— 用户点「留住这一段」：存对话原文 + 生成一句话 takeaway */
export async function POST(request: NextRequest) {
  const memberId = await requireMember();
  if (!memberId) return NextResponse.json({ error: 'not-logged-in' }, { status: 401 });
  const sb = memoryClient();
  if (!sb) return NextResponse.json({ error: 'not-configured' }, { status: 500 });

  let body: SaveBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'bad-json' }, { status: 400 });
  }

  const pathId = typeof body.pathId === 'string' ? body.pathId.slice(0, 40) : '';
  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  const turns = rawMessages
    .filter(
      (m): m is { role: string; content: string } =>
        !!m &&
        typeof (m as { role?: unknown }).role === 'string' &&
        typeof (m as { content?: unknown }).content === 'string' &&
        !!(m as { content: string }).content.trim(),
    )
    .map(m => ({ role: m.role === 'user' ? '我' : 'phil-coach', content: m.content.trim() }));

  if (!turns.some(t => t.role === '我')) {
    return NextResponse.json({ error: 'nothing-to-keep' }, { status: 400 });
  }

  // 数量上限：温柔拒绝而不是悄悄丢弃
  const { count } = await sb
    .from('phil_coach_memories')
    .select('id', { count: 'exact', head: true })
    .eq('node_id', memberId);
  if ((count ?? 0) >= MAX_MEMORIES_PER_NODE) {
    return NextResponse.json({ error: 'memory-full' }, { status: 409 });
  }

  // 对话原文（超长时保尾部——越靠后的越接近觉察）
  let content = turns.map(t => `${t.role}：${t.content}`).join('\n\n');
  if (content.length > MAX_MEMORY_CONTENT) {
    content = `…（前文略）\n${content.slice(-MAX_MEMORY_CONTENT)}`;
  }

  // 生成一句话 insight + 可选微行动 todo（零 DDL 双行格式，失败时回落到最后一条用户消息）
  const locale = await getLocale();
  const lastUser = [...turns].reverse().find(t => t.role === '我')?.content ?? '';
  let insight = lastUser.slice(0, 45);
  let todo = '';
  try {
    const systemPrompt =
      locale === 'en'
        ? 'You will read a coaching conversation. Return a JSON object with exactly two string fields: {"insight":"...","todo":"..."}. "insight": one concise first-person sentence (<=25 words) capturing what the user noticed or wants to hold onto, staying close to their own words. "todo": ONLY if the user explicitly named a concrete small next step they want to try, summarize it in first person (<=20 words); otherwise return an empty string "". Never invent a task for the user.'
        : '你会看到一段教练对话。请只输出 JSON 对象：{"insight":"...","todo":"..."}。1) insight：用一句话（不超过45字）记下这位用户自己看见的核心觉察或想带走的东西，尽量用 ta 自己的原话措辞，以第一人称写。2) todo：仅当用户在对话里明确提到接下来想试的一个具体小行动或打算时，用第一人称简短记下（不超过36字）；如果用户没有提到具体行动打算，todo 必须输出空字符串 ""，绝不替用户硬编任务。';
    const generated = await createChatCompletion({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content },
      ],
      temperature: 0.3,
      responseFormat: { type: 'json_object' },
      // core 档走 google/gemini-3.8-flash 时 max_tokens 含隐藏 reasoning tokens，留足余量防正文被截断为空
      maxTokens: 600,
      timeoutMs: 30000,
    });
    if (generated && generated.trim()) {
      const cleaned = generated
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      try {
        const parsed = JSON.parse(cleaned) as { insight?: unknown; todo?: unknown };
        if (typeof parsed.insight === 'string' && parsed.insight.trim()) {
          insight = parsed.insight.trim();
        }
        if (typeof parsed.todo === 'string' && parsed.todo.trim()) {
          todo = parsed.todo.trim();
        }
      } catch {
        insight = cleaned.replace(/^["'“”]+|["'“”]+$/g, '').slice(0, 60);
      }
    }
  } catch {
    /* 回落已就位 */
  }
  const takeaway = serializeMemoryTakeaway({ insight, todo, todoDone: false });

  const { data, error } = await sb
    .from('phil_coach_memories')
    .insert({ node_id: memberId, content, takeaway, path_id: pathId })
    .select('id, content, takeaway, path_id, created_at')
    .single();
  if (error) return NextResponse.json({ error: 'insert-failed' }, { status: 500 });
  return NextResponse.json({ memory: data });
}

/** PATCH /api/phil-coach/memory —— 勾选/取消勾选某条记忆里的微行动（Todo） */
export async function PATCH(request: NextRequest) {
  const memberId = await requireMember();
  if (!memberId) return NextResponse.json({ error: 'not-logged-in' }, { status: 401 });
  const sb = memoryClient();
  if (!sb) return NextResponse.json({ error: 'not-configured' }, { status: 500 });

  let body: { id?: unknown; todoDone?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'bad-json' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) return NextResponse.json({ error: 'missing-id' }, { status: 400 });

  const { data: row, error: fetchError } = await sb
    .from('phil_coach_memories')
    .select('id, takeaway')
    .eq('id', id)
    .eq('node_id', memberId)
    .maybeSingle();
  if (fetchError) return NextResponse.json({ error: 'query-failed' }, { status: 500 });
  if (!row) return NextResponse.json({ error: 'not-found' }, { status: 404 });

  const parsed = parseMemoryTakeaway(row.takeaway);
  if (!parsed.todo) return NextResponse.json({ error: 'no-todo' }, { status: 400 });

  const takeaway = serializeMemoryTakeaway({
    insight: parsed.insight,
    todo: parsed.todo,
    todoDone: Boolean(body.todoDone),
  });

  const { error: updateError } = await sb
    .from('phil_coach_memories')
    .update({ takeaway })
    .eq('id', id)
    .eq('node_id', memberId);
  if (updateError) return NextResponse.json({ error: 'update-failed' }, { status: 500 });

  return NextResponse.json({ ok: true, takeaway });
}

/** DELETE /api/phil-coach/memory?id=… —— 删除自己的一条记忆 */
export async function DELETE(request: NextRequest) {
  const memberId = await requireMember();
  if (!memberId) return NextResponse.json({ error: 'not-logged-in' }, { status: 401 });
  const sb = memoryClient();
  if (!sb) return NextResponse.json({ error: 'not-configured' }, { status: 500 });

  const id = request.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'missing-id' }, { status: 400 });

  const { error } = await sb
    .from('phil_coach_memories')
    .delete()
    .eq('id', id)
    .eq('node_id', memberId); // 只能删自己的
  if (error) return NextResponse.json({ error: 'delete-failed' }, { status: 500 });
  return NextResponse.json({ ok: true });
}
