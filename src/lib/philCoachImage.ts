// phil-coach 图片附件辅助：前后端共用的校验/裁剪/存档文本逻辑，以及浏览器端压缩。
// 遵循「说完就散」原则：图片不落盘、不上传存储桶，仅在当次对话请求里以 Data URL 传给视觉模型。

export const MAX_IMAGES_PER_MESSAGE = 6;
export const MAX_IMAGE_RAW_BYTES = 15 * 1024 * 1024;
/** 单张压缩后 Data URL 字符上限（约 700KB 二进制） */
export const MAX_IMAGE_DATA_URL_CHARS = 950_000;
/** 单次 /api/phil-coach 请求携带的图片总字符预算（兼容最多 6 张图与文档文本，严防超出 Vercel 4.5MB 请求体限制） */
export const MAX_TOTAL_PAYLOAD_IMAGE_CHARS = 3_200_000;
/** 多轮历史里最多保留最近多少个带图用户轮次的原图给模型 */
export const MAX_IMAGE_TURNS_IN_CONTEXT = 2;

const ALLOWED_DATA_URL_RE = /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]{32,}={0,2}$/;

export function isValidImageDataUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value.length > MAX_IMAGE_DATA_URL_CHARS) return false;
  return ALLOWED_DATA_URL_RE.test(value);
}

/** 供「把这段留给自己」复制与「留住这一段」记忆保存使用的纯文字表示 */
export function formatTurnTextForArchive(
  text: string,
  imageCount: number,
  locale: 'zh' | 'en' = 'zh',
  docNames: string[] = [],
): string {
  const clean = text.trim();
  const count = Math.max(0, Math.trunc(imageCount));
  const cleanDocs = (docNames || []).map(name => name.trim()).filter(Boolean);
  const tags: string[] = [];
  if (count > 0) {
    tags.push(
      locale === 'en'
        ? `[Attached ${count} ${count === 1 ? 'image' : 'images'}]`
        : `[附了 ${count} 张图片]`,
    );
  }
  if (cleanDocs.length > 0) {
    tags.push(
      locale === 'en'
        ? `[Attached ${cleanDocs.length === 1 ? 'document' : 'documents'}: ${cleanDocs.join(', ')}]`
        : `[附了文档：${cleanDocs.join('、')}]`,
    );
  }
  if (tags.length === 0) return clean;
  const tagBlock = tags.join('\n');
  return clean ? `${tagBlock}\n${clean}` : tagBlock;
}

function earlierImagesTag(count: number, locale: 'zh' | 'en' = 'zh'): string {
  return locale === 'en'
    ? `[Shared ${count} ${count === 1 ? 'image' : 'images'} earlier]`
    : `[此前分享了 ${count} 张图片]`;
}

/**
 * 倒序保留最新带图轮次的原图：
 * - 最新一条用户消息里的有效图片优先保留（受 maxTotalChars 约束）；
 * - 超过 maxImageTurns 或超出 maxTotalChars 的旧图从请求中剥离，并补上文字标记。
 */
export function pruneThreadImagesForRequest<
  T extends { role: 'user' | 'assistant'; content: string; images?: string[] },
>(
  messages: T[],
  options: { maxTotalChars?: number; maxImageTurns?: number; locale?: 'zh' | 'en' } = {},
): T[] {
  const maxTotalChars = options.maxTotalChars ?? MAX_TOTAL_PAYLOAD_IMAGE_CHARS;
  const maxImageTurns = options.maxImageTurns ?? MAX_IMAGE_TURNS_IN_CONTEXT;
  const locale = options.locale ?? 'zh';

  let usedChars = 0;
  let keptTurns = 0;
  const result = new Array<T>(messages.length);

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg.role !== 'user' || !Array.isArray(msg.images) || msg.images.length === 0) {
      result[i] = msg;
      continue;
    }

    const validImages = msg.images.filter(isValidImageDataUrl).slice(0, MAX_IMAGES_PER_MESSAGE);
    if (validImages.length === 0) {
      const rest = { ...msg };
      delete rest.images;
      result[i] = rest;
      continue;
    }

    if (keptTurns >= maxImageTurns) {
      const tag = earlierImagesTag(validImages.length, locale);
      const rest = { ...msg };
      delete rest.images;
      rest.content = msg.content.trim() ? `${tag}\n${msg.content.trim()}` : tag;
      result[i] = rest;
      continue;
    }

    const turnChars = validImages.reduce((sum, url) => sum + url.length, 0);
    if (usedChars + turnChars <= maxTotalChars) {
      usedChars += turnChars;
      keptTurns += 1;
      result[i] = { ...msg, images: validImages };
      continue;
    }

    // 超出总预算：若是当前最新带图轮次且还没有保留过任何图，尽量塞进能放下的前缀
    if (keptTurns === 0) {
      const fitted: string[] = [];
      for (const url of validImages) {
        if (usedChars + url.length <= maxTotalChars) {
          fitted.push(url);
          usedChars += url.length;
        }
      }
      if (fitted.length > 0) {
        keptTurns += 1;
        const dropped = validImages.length - fitted.length;
        const content =
          dropped > 0
            ? msg.content.trim()
              ? `${earlierImagesTag(dropped, locale)}\n${msg.content.trim()}`
              : earlierImagesTag(dropped, locale)
            : msg.content;
        result[i] = { ...msg, content, images: fitted };
        continue;
      }
    }

    const tag = earlierImagesTag(validImages.length, locale);
    const rest = { ...msg };
    delete rest.images;
    rest.content = msg.content.trim() ? `${tag}\n${msg.content.trim()}` : tag;
    result[i] = rest;
  }

  return result;
}

export type PrepareImageResult =
  | { ok: true; dataUrl: string }
  | { ok: false; reason: 'unsupported' | 'too-large' };

type DecodedImage = {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  close: () => void;
};

async function decodeImage(file: File): Promise<DecodedImage | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        width: bmp.width,
        height: bmp.height,
        draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h),
        close: () => bmp.close(),
      };
    } catch {
      // 回退到 <img> + ObjectURL，兼容部分 iOS/Safari 格式解码路径
    }
  }

  if (typeof Image === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return null;
  }

  const objectUrl = URL.createObjectURL(file);
  return new Promise<DecodedImage | null>(resolve => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        close: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

/**
 * 按「总像素面积 + 放宽后的最长边」双约束等比缩放：
 * 普通照片限制体积，手机全屏截图与微信长截图则保住足够横向分辨率让小字清晰可读。
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxPixels: number,
  maxLongEdge: number,
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const longest = Math.max(width, height);
  const pixelScale = Math.sqrt(maxPixels / (width * height));
  const edgeScale = maxLongEdge / longest;
  const scale = Math.min(1, pixelScale, edgeScale);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function encodeScaledJpeg(
  decoded: DecodedImage,
  maxPixels: number,
  maxLongEdge: number,
  quality: number,
): string | null {
  const longest = Math.max(decoded.width, decoded.height);
  if (!longest || !Number.isFinite(longest)) return null;
  const { width: w, height: h } = computeScaledDimensions(
    decoded.width,
    decoded.height,
    maxPixels,
    maxLongEdge,
  );
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // 透明底 PNG 转 JPEG 会发黑，先铺一层白底
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  decoded.draw(ctx, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

const COMPRESSION_TIERS: Array<{
  maxPixels: number;
  maxLongEdge: number;
  quality: number;
  targetMaxChars: number;
}> = [
  { maxPixels: 1_500_000, maxLongEdge: 2800, quality: 0.78, targetMaxChars: 520_000 },
  { maxPixels: 1_000_000, maxLongEdge: 2200, quality: 0.7, targetMaxChars: 520_000 },
  { maxPixels: 650_000, maxLongEdge: 1600, quality: 0.62, targetMaxChars: MAX_IMAGE_DATA_URL_CHARS },
];

/** 浏览器端压缩图片为安全可控的 JPEG Data URL（兼顾 6 图同发时的总体积与长截图文字清晰度） */
export async function prepareCoachImage(file: File): Promise<PrepareImageResult> {
  if (!file || typeof file.size !== 'number') {
    return { ok: false, reason: 'unsupported' };
  }
  if (file.size > MAX_IMAGE_RAW_BYTES) {
    return { ok: false, reason: 'too-large' };
  }
  if (file.type && !file.type.startsWith('image/')) {
    return { ok: false, reason: 'unsupported' };
  }

  const decoded = await decodeImage(file);
  if (!decoded) {
    return { ok: false, reason: 'unsupported' };
  }

  try {
    let producedAny = false;
    for (const tier of COMPRESSION_TIERS) {
      const dataUrl = encodeScaledJpeg(decoded, tier.maxPixels, tier.maxLongEdge, tier.quality);
      if (!dataUrl) continue;
      producedAny = true;
      if (dataUrl.length <= tier.targetMaxChars && isValidImageDataUrl(dataUrl)) {
        return { ok: true, dataUrl };
      }
    }
    return { ok: false, reason: producedAny ? 'too-large' : 'unsupported' };
  } catch {
    return { ok: false, reason: 'unsupported' };
  } finally {
    decoded.close();
  }
}
