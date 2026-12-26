import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { isAdminId } from '@/lib/admin';
import { isWechatArticleUrl } from '@/lib/space/channels';
import { getAuthenticatedMemberId } from '@/lib/session';
import { fetchArticleMetadata, fetchSafePublicUrl } from '@/lib/wechatArticleMeta';

const BUCKET = 'works';
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 20;
const rateHits = new Map<string, number[]>();

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

function allowRate(key: string): boolean {
  const now = Date.now();
  const kept = (rateHits.get(key) ?? []).filter(ts => now - ts < RATE_WINDOW_MS);
  if (kept.length >= RATE_MAX) return false;
  kept.push(now);
  rateHits.set(key, kept);
  return true;
}

function extFromImageType(contentType: string): string | null {
  if (contentType.includes('jpeg') || contentType.includes('jpg')) return 'jpg';
  if (contentType.includes('png')) return 'png';
  if (contentType.includes('webp')) return 'webp';
  if (contentType.includes('gif')) return 'gif';
  return null;
}

/**
 * POST /api/works/parse-url
 * 解析公众号文章或公开网页的标题、摘要与封面图，并将封面转存到本站 works 公开桶，规避防盗链裂图。
 */
export async function POST(request: NextRequest) {
  let body: { nodeId?: unknown; url?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid-json' }, { status: 400, headers: NO_STORE });
  }

  const nodeId = typeof body.nodeId === 'string' ? body.nodeId.trim() : '';
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  if (!UUID_RE.test(nodeId)) {
    return NextResponse.json({ ok: false, error: 'invalid-node-id' }, { status: 400, headers: NO_STORE });
  }

  const memberId = await getAuthenticatedMemberId();
  const isOwner = !!memberId && memberId.toLowerCase() === nodeId.toLowerCase();
  const isAdmin = isAdminId(memberId);
  if (!isOwner && !isAdmin) {
    return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403, headers: NO_STORE });
  }

  if (!/^https:\/\//i.test(url)) {
    return NextResponse.json({ ok: false, error: 'bad-url', message: '请粘贴以 https:// 开头的文章链接' }, { status: 400, headers: NO_STORE });
  }

  if (!allowRate(memberId!.toLowerCase())) {
    return NextResponse.json({ ok: false, error: 'rate-limited', message: '读取太频繁了，过几分钟再试' }, { status: 429, headers: NO_STORE });
  }

  const fallbackIsWechat = isWechatArticleUrl(url);
  let meta;
  try {
    meta = await fetchArticleMetadata(url);
  } catch (err) {
    console.warn('[api/works/parse-url] fetch failed', (err as Error).message);
    return NextResponse.json({ ok: false, error: 'unable-to-extract', isWechatArticle: fallbackIsWechat }, { headers: NO_STORE });
  }

  if (meta.blocked || !meta.title) {
    return NextResponse.json({ ok: false, error: 'unable-to-extract', isWechatArticle: meta.isWechatArticle }, { headers: NO_STORE });
  }

  let coverUrl: string | null = null;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (meta.rawCoverUrl && supabaseUrl && serviceKey) {
    try {
      const imgRes = await fetchSafePublicUrl(meta.rawCoverUrl, {
        maxBytes: MAX_IMAGE_BYTES,
        timeoutMs: 6500,
        requireFullBody: true,
        headers: {
          Referer: 'https://mp.weixin.qq.com/',
          Accept: 'image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
        },
      });
      const ext = extFromImageType(imgRes.contentType);
      if (ext && imgRes.buffer.byteLength > 200) {
        const sb = createClient(supabaseUrl, serviceKey);
        const rand = Math.random().toString(36).slice(2, 8);
        const filePath = `${nodeId.toLowerCase()}/wx_${Date.now()}_${rand}.${ext}`;
        const { error: upErr } = await sb.storage.from(BUCKET).upload(filePath, imgRes.buffer, {
          contentType: imgRes.contentType.split(';')[0].trim() || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
          upsert: true,
        });
        if (!upErr) {
          const { data: pub } = sb.storage.from(BUCKET).getPublicUrl(filePath);
          coverUrl = pub.publicUrl;
        }
      }
    } catch (err) {
      console.warn('[api/works/parse-url] cover mirror skipped', (err as Error).message);
    }
  }

  return NextResponse.json({
    ok: true,
    title: meta.title,
    desc: meta.desc,
    coverUrl,
    accountName: meta.accountName,
    isWechatArticle: meta.isWechatArticle,
  }, { headers: NO_STORE });
}
