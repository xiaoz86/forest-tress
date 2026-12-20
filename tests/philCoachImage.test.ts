import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_IMAGE_DATA_URL_CHARS,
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

test('formatTurnTextForArchive 正确处理中英文纯字、纯图与图文混合', () => {
  assert.equal(formatTurnTextForArchive('今天有点累', 0, 'zh'), '今天有点累');
  assert.equal(formatTurnTextForArchive('', 2, 'zh'), '[附了 2 张图片]');
  assert.equal(formatTurnTextForArchive('看看这页书', 1, 'zh'), '[附了 1 张图片]\n看看这页书');

  assert.equal(formatTurnTextForArchive('', 1, 'en'), '[Attached 1 image]');
  assert.equal(formatTurnTextForArchive('Look at this', 3, 'en'), '[Attached 3 images]\nLook at this');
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
