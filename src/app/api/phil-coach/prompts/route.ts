import { NextResponse } from 'next/server';
import { getAuthenticatedMemberId } from '@/lib/session';
import { getLocale } from '@/lib/locale';
import { createChatCompletion, getLLMConfig } from '@/lib/llm';
import { PROFILE_PATH } from '@/lib/philCoach';
import { memoryClient } from '@/lib/philCoachMemory';
import { normalizeGeneratedPromptCards, parseMemoryTakeaway } from '@/lib/philCoachPrompts';

export const runtime = 'nodejs';

// 轻量限流：按登录会员限制 10 分钟最多主动生成 12 次专属问句卡
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 12;
const rateBuckets = new Map<string, number[]>();

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const bucket = (rateBuckets.get(key) || []).filter(t => now - t < RATE_WINDOW_MS);
  if (bucket.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(key, bucket);
    return true;
  }
  bucket.push(now);
  rateBuckets.set(key, bucket);
  if (rateBuckets.size > 2000) {
    for (const k of Array.from(rateBuckets.keys()).slice(0, 1000)) rateBuckets.delete(k);
  }
  return false;
}

/**
 * POST /api/phil-coach/prompts
 * 基于已登录社员的资料种子与近期「留住这一段」觉察/小行动（Todo），
 * 生成 3 张 Co-Active 风格的今日专属内省问题卡作为对话切入口。
 */
export async function POST() {
  const memberId = await getAuthenticatedMemberId();
  if (!memberId) {
    return NextResponse.json({ error: 'not-logged-in' }, { status: 401 });
  }
  if (isRateLimited(memberId)) {
    return NextResponse.json({ error: 'rate-limited', cards: [] }, { status: 429 });
  }
  if (!getLLMConfig()) {
    return NextResponse.json({ cards: [] });
  }

  const sb = memoryClient();
  if (!sb) {
    return NextResponse.json({ cards: [] });
  }

  const [{ data: seedRows }, { data: memRows }] = await Promise.all([
    sb
      .from('phil_coach_memories')
      .select('content')
      .eq('node_id', memberId)
      .eq('path_id', PROFILE_PATH)
      .limit(1),
    sb
      .from('phil_coach_memories')
      .select('takeaway, path_id, created_at')
      .eq('node_id', memberId)
      .neq('path_id', PROFILE_PATH)
      .order('created_at', { ascending: false })
      .limit(5),
  ]);

  const profile = seedRows?.[0]?.content?.trim() || '';
  const memories = memRows ?? [];
  if (!profile && memories.length === 0) {
    return NextResponse.json({ cards: [] });
  }

  const memoryLines = memories.map(row => {
    const d = new Date(row.created_at);
    const when = `${d.getMonth() + 1}/${d.getDate()}`;
    const parsed = parseMemoryTakeaway(row.takeaway);
    if (parsed.todo) {
      const state = parsed.todoDone ? '已完成' : '待尝试/未勾选';
      return `- (${when}) 觉察：${parsed.insight}｜小行动（${state}）：${parsed.todo}`;
    }
    return `- (${when}) 觉察：${parsed.insight}`;
  });

  const contextBlock = [
    profile ? `【个人资料种子】\n${profile.slice(0, 1200)}` : '',
    memoryLines.length ? `【近期留住的觉察与小行动（从新到旧）】\n${memoryLines.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const locale = await getLocale();
  const systemPrompt =
    locale === 'en'
      ? `You are PhilCoach, a Co-Active virtual life coach inside Nearby Forest. Based on the member's profile seed and/or recent reflections & micro-actions, generate 3 warm, gentle, specific self-reflection starter cards in English.
Return JSON only: {"cards":[{"badge":"...","pathId":"heard|untangle|choice|mirror|open","question":"...","subHint":"..."}]}
Rules:
1. Card 1: If there is an unfinished micro-action (todo) or recent reflection, gently revisit the experience with genuine curiosity — NEVER ask "did you do it?" or sound like checking homework. Focus on what shifted, felt alive, or pulled back. If there are no memories yet, echo the seed/wish in their profile.
2. Card 2: Softly resonate with something they are working on, caring about, or seeking in their profile — without boxing them into rigid job labels.
3. Card 3: Offer a gentle pause for today's energy, body, or inner pace.
4. Each "question" must contain EXACTLY ONE open question and ONE question mark (<= 32 words).
5. "badge" is a short 1-3 word label (e.g., "Gentle check-in", "From your seed", "Daily pause"). "subHint" is one soft line (<= 16 words) helping them begin typing.`
      : `你是「附近森林」里的 Co-Active 共创式虚拟生命教练 PhilCoach。请根据这位社员的个人资料种子和近期留住的觉察/小行动（如有），生成 3 张温暖、具体、有分寸的中文「今日专属内省问题卡」，帮助 ta 轻松找到今天梳理的切入口。
只输出 JSON：{"cards":[{"badge":"...","pathId":"heard|untangle|choice|mirror|open","question":"...","subHint":"..."}]}
要求：
1. 第 1 张：若近期记忆里有尚未勾选完成的小行动（todo）或最近一次觉察，用好奇体验的口吻温和回访（严禁像催交作业一样问「你做到了吗/完成了吗」，只问这几天生活里的感受、松动或拉扯）；若没有对话记忆，就呼应 ta 资料里的「心里的种子」或「正在寻找什么」。
2. 第 2 张：轻轻呼应 ta 正在做的事或关心的议题（不贴死板职业标签），问一个照见当下状态或卡点的开放问题。
3. 第 3 张：给今天留一个贴近身心节奏的停顿与松绑之问。
4. 每张卡的 question 必须**只有一个问句、一个问号**（不超过 55 字），自然像懂 ta 的人在轻声发问，不说教、不空泛。
5. badge 为 2～5 个字的短标签（如「回访小行动」「呼应种子」「今日松绑」）；subHint 为一句 15～32 字的温柔提示，帮 ta 放下「答得对」的压力、直接开口。`;

  try {
    const raw = await createChatCompletion({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: contextBlock },
      ],
      temperature: 0.72,
      responseFormat: { type: 'json_object' },
      tier: 'core',
      maxTokens: 900,
      timeoutMs: 25000,
    });
    if (!raw) return NextResponse.json({ cards: [] });
    const cleaned = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as { cards?: unknown };
    return NextResponse.json({ cards: normalizeGeneratedPromptCards(parsed.cards) });
  } catch {
    return NextResponse.json({ cards: [] });
  }
}
