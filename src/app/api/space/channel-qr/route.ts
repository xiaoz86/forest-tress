import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { isAdminId } from '@/lib/admin';
import { getAuthenticatedMemberId } from '@/lib/session';

const BUCKET = 'works';
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/**
 * POST /api/space/channel-qr
 * 上传自媒体渠道二维码原图（JPG/PNG/WebP 直传保真；HEIC/HEIF 自动转 PNG）。
 * 存入公开 works 桶：`${nodeId}/channels/qr_<ts>_<rand>.<ext>`。
 */
export async function POST(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: 'supabase-not-configured', message: '存储服务暂未配置' }, { status: 500, headers: NO_STORE });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'invalid-form', message: '请求格式不对' }, { status: 400, headers: NO_STORE });
  }

  const nodeId = (form.get('nodeId') as string | null)?.trim() || '';
  if (!UUID_RE.test(nodeId)) {
    return NextResponse.json({ error: 'invalid-node-id', message: '缺少成员信息' }, { status: 400, headers: NO_STORE });
  }

  const memberId = await getAuthenticatedMemberId();
  const isOwner = !!memberId && memberId.toLowerCase() === nodeId.toLowerCase();
  const isAdmin = isAdminId(memberId);
  if (!isOwner && !isAdmin) {
    return NextResponse.json({ error: 'forbidden', message: '只有本人或管理员可以上传二维码' }, { status: 403, headers: NO_STORE });
  }

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: 'missing-file', message: '请选择一张二维码图片' }, { status: 400, headers: NO_STORE });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'file-too-large', message: '图片过大，请控制在 5MB 以内' }, { status: 400, headers: NO_STORE });
  }

  const rawExt = (file.name.split('.').pop() || '').toLowerCase().slice(0, 6);
  const isHeic = file.type === 'image/heic' || file.type === 'image/heif' || rawExt === 'heic' || rawExt === 'heif';
  if (!ALLOWED_MIME.has(file.type) && !isHeic) {
    return NextResponse.json({ error: 'bad-file-type', message: '请上传 JPG / PNG / WebP / HEIC 图片' }, { status: 400, headers: NO_STORE });
  }

  let uploadBuf: Buffer | ArrayBuffer = await file.arrayBuffer();
  let contentType = file.type || 'image/png';
  let ext = rawExt === 'jpeg' ? 'jpg' : (['jpg', 'png', 'webp'].includes(rawExt) ? rawExt : '');

  if (isHeic) {
    try {
      uploadBuf = await sharp(Buffer.from(uploadBuf)).png().toBuffer();
      contentType = 'image/png';
      ext = 'png';
    } catch (err) {
      console.error('[api/space/channel-qr] heic convert failed', err);
      return NextResponse.json(
        { error: 'heic-convert-failed', message: 'HEIC 图片转换失败，请改传 JPG 或 PNG 截图' },
        { status: 400, headers: NO_STORE },
      );
    }
  } else if (!ext) {
    ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
  }

  const sb = createClient(supabaseUrl, serviceKey);
  try {
    const list = await sb.storage.listBuckets();
    if (list.data && !list.data.some(b => b.name === BUCKET)) {
      await sb.storage.createBucket(BUCKET, {
        public: true,
        fileSizeLimit: MAX_BYTES,
      });
    }
  } catch {
    // upload 失败会再报错
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const filePath = `${nodeId.toLowerCase()}/channels/qr_${Date.now()}_${rand}.${ext}`;
  const { error: upErr } = await sb.storage.from(BUCKET).upload(filePath, uploadBuf, {
    contentType,
    upsert: true,
  });
  if (upErr) {
    console.error('[api/space/channel-qr] upload failed', upErr.message);
    return NextResponse.json({ error: 'upload-failed', message: '上传失败，请稍后再试' }, { status: 500, headers: NO_STORE });
  }

  const { data: pub } = sb.storage.from(BUCKET).getPublicUrl(filePath);
  return NextResponse.json({ ok: true, qrUrl: pub.publicUrl }, { headers: NO_STORE });
}
