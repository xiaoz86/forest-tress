import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_IMAGES_PER_MESSAGE,
  MAX_IMAGE_DATA_URL_CHARS,
  computeScaledDimensions,
  formatTurnTextForArchive,
  isValidImageDataUrl,
  pruneThreadImagesForRequest,
} from '../src/lib/philCoachImage.ts';

const VALID_BASE64 = 'A'.repeat(64);
const validJpeg = (fill = 'A', len = 64) => `data:image/jpeg;base64,${fill.repeat(len)}`;

test('isValidImageDataUrl 允许 jpeg/png/webp/gif，拒绝 svg、外链、超长和非法 base64', () => {
  assert.equal(isValidImageDataUrl(`data:image/jpeg;base64,${VALID_BASE64}`), true);
  assert.equal(isValidImageDataUrl(`data:image/png;base64,${VALID_BASE64}`), true);
  assert.equal(isValidImageDataUrl(`data:image/webp;base64,${VALID_BASE64}`), true);
  assert.equal(isValidImageDataUrl(`data:image/gif;base64,${VALID_BASE64}`), true);

  assert.equal(isValidImageDataUrl(`data:image/svg+xml;base64,${VALID_BASE64}`), false);
  assert.equal(isValidImageDataUrl('https://example.com/photo.jpg'), false);
  assert.equal(isValidImageDataUrl('data:image/jpeg;base64,short'), false);
  assert.equal(isValidImageDataUrl(`data:image/jpeg;base64,${'A'.repeat(40)}!@#$`), false);
  assert.equal(
    isValidImageDataUrl(`data:image/jpeg;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_CHARS)}`),
    false,
  );
  assert.equal(isValidImageDataUrl(null), false);
});

test('formatTurnTextForArchive 正确处理中英文纯字、纯图、纯文档与图文文档混合', () => {
  assert.equal(formatTurnTextForArchive('今天有点累', 0, 'zh'), '今天有点累');
  assert.equal(formatTurnTextForArchive('', 2, 'zh'), '[附了 2 张图片]');
  assert.equal(formatTurnTextForArchive('看看这页书', 1, 'zh'), '[附了 1 张图片]\n看看这页书');
  assert.equal(
    formatTurnTextForArchive('帮我看看这份复盘', 0, 'zh', ['年终复盘.docx', '随笔.md']),
    '[附了文档：年终复盘.docx、随笔.md]\n帮我看看这份复盘',
  );
  assert.equal(
    formatTurnTextForArchive('', 2, 'zh', ['日记.txt']),
    '[附了 2 张图片]\n[附了文档：日记.txt]',
  );

  assert.equal(formatTurnTextForArchive('', 1, 'en'), '[Attached 1 image]');
  assert.equal(formatTurnTextForArchive('Look at this', 3, 'en'), '[Attached 3 images]\nLook at this');
  assert.equal(
    formatTurnTextForArchive('My notes', 1, 'en', ['review.docx']),
    '[Attached 1 image]\n[Attached document: review.docx]\nMy notes',
  );
});

test('单条消息最多支持 6 张图片，超出的第 7 张在裁剪时自动截断', () => {
  assert.equal(MAX_IMAGES_PER_MESSAGE, 6);
  const imgs = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(ch => validJpeg(ch, 64));
  const pruned = pruneThreadImagesForRequest(
    [{ role: 'user', content: '六张图', images: imgs }],
    { maxImageTurns: 2, maxTotalChars: 100_000 },
  );
  assert.equal(pruned[0].images?.length, 6);
  assert.deepEqual(pruned[0].images, imgs.slice(0, 6));
});

test('pruneThreadImagesForRequest 保留最新轮次图片，裁剪超额旧轮次并补上文字标记', () => {
  const img1 = validJpeg('A', 64);
  const img2 = validJpeg('B', 64);
  const img3 = validJpeg('C', 64);

  const pruned = pruneThreadImagesForRequest(
    [
      { role: 'user', content: '第一张图', images: [img1] },
      { role: 'assistant', content: '我看到你的分享。' },
      { role: 'user', content: '', images: [img2] },
      { role: 'assistant', content: '这一页很有力量。' },
      { role: 'user', content: '这是最新的', images: [img3] },
    ],
    { maxImageTurns: 2, maxTotalChars: 1000 },
  );

  // 最早一轮超出 maxImageTurns，被剥离图片并补文字标记
  assert.equal(pruned[0].images, undefined);
  assert.equal(pruned[0].content, '[此前分享了 1 张图片]\n第一张图');

  // 最近两个带图轮次保留原图
  assert.deepEqual(pruned[2].images, [img2]);
  assert.deepEqual(pruned[4].images, [img3]);
});

test('pruneThreadImagesForRequest 超出总字符预算时优先保留最新图片', () => {
  const big1 = validJpeg('A', 120);
  const big2 = validJpeg('B', 120);
  const big3 = validJpeg('C', 120);

  const pruned = pruneThreadImagesForRequest(
    [
      { role: 'user', content: '', images: [big1] },
      { role: 'assistant', content: '嗯。' },
      { role: 'user', content: '看这两张', images: [big2, big3] },
    ],
    { maxImageTurns: 2, maxTotalChars: big2.length + big3.length + 10 },
  );

  assert.equal(pruned[0].images, undefined);
  assert.equal(pruned[0].content, '[此前分享了 1 张图片]');
  assert.deepEqual(pruned[2].images, [big2, big3]);
});

test('pruneThreadImagesForRequest 在英文界面下生成英文图片历史标记', () => {
  const img1 = validJpeg('A', 64);
  const img2 = validJpeg('B', 64);
  const pruned = pruneThreadImagesForRequest(
    [
      { role: 'user', content: 'Earlier note', images: [img1] },
      { role: 'assistant', content: 'I see it.' },
      { role: 'user', content: '', images: [img2] },
    ],
    { maxImageTurns: 1, maxTotalChars: 1000, locale: 'en' },
  );
  assert.equal(pruned[0].images, undefined);
  assert.equal(pruned[0].content, '[Shared 1 image earlier]\nEarlier note');
  assert.deepEqual(pruned[2].images, [img2]);
});

test('computeScaledDimensions 兼顾普通照片控体积与手机长截图可读清晰度', () => {
  // 普通 4:3 高清照片（4000×3000）：按 2M 像素缩放，约 1633×1225
  const photo = computeScaledDimensions(4000, 3000, 2_000_000, 3200);
  assert.ok(photo.width <= 1650 && photo.width >= 1600);
  assert.ok(photo.height <= 1250 && photo.height >= 1200);

  // 手机全屏截图（1179×2556）：保留 800px+ 横向分辨率，字迹清晰
  const phone = computeScaledDimensions(1179, 2556, 2_000_000, 3200);
  assert.ok(phone.width >= 950 && phone.width <= 980, `phone.width=${phone.width}`);
  assert.ok(phone.height >= 2050 && phone.height <= 2120, `phone.height=${phone.height}`);

  // 微信超长截图（1179×5000）：受 2M 像素约束缩至约 687×2912，不再被旧逻辑 1280 压成 302px
  const longShot = computeScaledDimensions(1179, 5000, 2_000_000, 3200);
  assert.ok(longShot.width >= 680 && longShot.width <= 700, `longShot.width=${longShot.width}`);
  assert.ok(longShot.height >= 2880 && longShot.height <= 2950, `longShot.height=${longShot.height}`);

  // 本身足够小的图不放大
  const tiny = computeScaledDimensions(640, 480, 2_000_000, 3200);
  assert.deepEqual(tiny, { width: 640, height: 480 });
});
