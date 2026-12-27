import assert from 'node:assert/strict';
import test from 'node:test';
import {
  channelActionLabel,
  cleanChannelDisplayName,
  coverChannelIcons,
  detectPlatformFromUrl,
  isChannelsFinderId,
  isWechatArticleUrl,
  isWorkDuplicatedByChannels,
  normalizePastedUrl,
  sanitizeChannelList,
  shouldOpenChannelLink,
  summarizeChannelPlatforms,
} from '../src/lib/space/channels.ts';
import {
  detectImageFormatFromBytes,
  isPrivateIp,
  parseArticleHtml,
} from '../src/lib/wechatArticleMeta.ts';

test('isWechatArticleUrl 仅放行 https://mp.weixin.qq.com/s 与 /s/...', () => {
  assert.equal(isWechatArticleUrl('https://mp.weixin.qq.com/s/AbCdEf123'), true);
  assert.equal(isWechatArticleUrl('https://mp.weixin.qq.com/s?__biz=MzA=&mid=1&idx=1&sn=abc'), true);
  assert.equal(isWechatArticleUrl('http://mp.weixin.qq.com/s/AbCdEf123'), false);
  assert.equal(isWechatArticleUrl('https://evil.com/mp.weixin.qq.com/s/123'), false);
  assert.equal(isWechatArticleUrl('javascript:alert(1)'), false);
  assert.equal(isWechatArticleUrl(''), false);
});

test('isChannelsFinderId 与 detectPlatformFromUrl', () => {
  assert.equal(isChannelsFinderId('sphAbc123XYZ_99'), true);
  assert.equal(isChannelsFinderId('普通视频号名称'), false);
  assert.equal(detectPlatformFromUrl('https://www.xiaohongshu.com/user/profile/123'), 'xiaohongshu');
  assert.equal(detectPlatformFromUrl('https://www.xiaoyuzhoufm.com/podcast/abc'), 'xiaoyuzhou');
  assert.equal(detectPlatformFromUrl('https://space.bilibili.com/12345'), 'bilibili');
  assert.equal(detectPlatformFromUrl('https://t.zsxq.com/xyz'), 'zsxq');
  assert.equal(detectPlatformFromUrl('https://example.com'), null);
});

test('cleanChannelDisplayName 去除与平台标签重复的前缀及空格书名号', () => {
  assert.equal(cleanChannelDisplayName('wechat_mp', '公众号：山林笔记'), '山林笔记');
  assert.equal(cleanChannelDisplayName('wechat_mp', '微信公众号 -「林间观察」'), '林间观察');
  assert.equal(cleanChannelDisplayName('xiaohongshu', '小红书：Rowan慢生活'), 'Rowan慢生活');
  assert.equal(cleanChannelDisplayName('xiaoyuzhou', '播客 《百种蜕变》'), '百种蜕变');
  assert.equal(cleanChannelDisplayName('xiaoyuzhou', '播客《百种蜕变》'), '百种蜕变');
  assert.equal(cleanChannelDisplayName('wechat_channels', '林间有风'), '林间有风');
});

test('normalizePastedUrl 从微信混合分享文案提取 URL 并升级 mp.weixin.qq.com 为 https', () => {
  assert.equal(
    normalizePastedUrl('推荐一篇好文 http://mp.weixin.qq.com/s/abc123 很有启发'),
    'https://mp.weixin.qq.com/s/abc123',
  );
  assert.equal(
    normalizePastedUrl('「标题」 https://www.xiaoyuzhoufm.com/podcast/xyz）'),
    'https://www.xiaoyuzhoufm.com/podcast/xyz',
  );
  assert.equal(normalizePastedUrl(''), '');
});

test('isPrivateIp 拦截 IPv4 映射十六进制格式、NAT64、6to4 与私网地址，放行公网地址', () => {
  assert.equal(isPrivateIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateIp('::ffff:7f00:1'), true);
  assert.equal(isPrivateIp('::ffff:c0a8:101'), true);
  assert.equal(isPrivateIp('::ffff:a00:1'), true);
  assert.equal(isPrivateIp('64:ff9b::1'), true);
  assert.equal(isPrivateIp('2002:7f00:1::'), true);
  assert.equal(isPrivateIp('100::1'), true);
  assert.equal(isPrivateIp('2001:db8::1'), true);
  assert.equal(isPrivateIp('169.254.169.254'), true);
  assert.equal(isPrivateIp('1.1.1.1'), false);
  assert.equal(isPrivateIp('::ffff:8.8.8.8'), false);
  assert.equal(isPrivateIp('2606:4700:4700::1111'), false);
});

test('detectImageFormatFromBytes 按文件头魔数识别真实图片格式并拒绝伪造内容', () => {
  assert.deepEqual(detectImageFormatFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), { ext: 'jpg', mime: 'image/jpeg' });
  assert.deepEqual(detectImageFormatFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), { ext: 'png', mime: 'image/png' });
  assert.deepEqual(
    detectImageFormatFromBytes(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    { ext: 'webp', mime: 'image/webp' },
  );
  assert.deepEqual(detectImageFormatFromBytes(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])), { ext: 'gif', mime: 'image/gif' });
  assert.equal(detectImageFormatFromBytes(Buffer.from('<html>not an image</html>')), null);
});

test('代表文章标题只跟随有效的公众号文章，兼容没有篇名的旧账号', () => {
  const ch = { platform: 'wechat_mp', name: '山林笔记', url: 'https://mp.weixin.qq.com/s/demo' };
  const title = '  连接内在资源，\n去创造  ';
  const [old, article, other, noUrl, otherSite, long] = sanitizeChannelList([
    ch,
    { ...ch, articleTitle: title, qrUrl: 'https://example.org/qr.png' },
    { ...ch, articleTitle: title, platform: 'website' },
    { ...ch, articleTitle: title, url: '' },
    { ...ch, articleTitle: title, url: 'https://example.org' },
    { ...ch, articleTitle: '文'.repeat(90) },
  ]);
  assert.equal(article.articleTitle, '连接内在资源， 去创造');
  assert.equal(article.url, ch.url);
  assert.equal(long.articleTitle?.length, 80);
  for (const item of [old, other, noUrl, otherSite]) assert.equal(item.articleTitle, undefined);
});

test('sanitizeChannelList 过滤空项、非法协议、补默认名并限制最多 8 条', () => {
  const input = [
    { id: 'c1', platform: 'wechat_mp', name: '山林笔记', url: 'https://mp.weixin.qq.com/s/abc', qrUrl: 'javascript:bad' },
    { id: 'empty', platform: 'xiaohongshu', name: '   ', handle: '', url: '', qrUrl: '' },
    { id: 'c2', platform: 'xiaoyuzhou', name: '', url: 'https://www.xiaoyuzhoufm.com/podcast/1' },
    ...Array.from({ length: 10 }, (_, i) => ({
      id: `extra_${i}`,
      platform: 'website',
      name: `站点${i}`,
      url: `https://example.com/${i}`,
    })),
  ];

  const out = sanitizeChannelList(input);
  assert.equal(out.length, 8);
  assert.equal(out[0].qrUrl, '');
  assert.equal(out[0].url, 'https://mp.weixin.qq.com/s/abc');
  assert.equal(out[1].name, '小宇宙');
  assert.equal(out[7].name, '站点5');
});

test('parseArticleHtml 正确提取公众号 og 信息、实体解码与升级 https 封面', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <meta property="og:title" content="在喧嚣里，种一片自己的&ldquo;附近森林&rdquo;" />
        <meta property="og:description" content="关于正念、教练与慢成长的一篇随笔 &amp; 笔记" />
        <meta property="og:image" content="http://mmbiz.qpic.cn/mmbiz_jpg/abc123/640?wx_fmt=jpeg" />
        <meta name="author" content="山林笔记" />
      </head>
    </html>
  `;
  const parsed = parseArticleHtml(html, 'https://mp.weixin.qq.com/s/test123');
  assert.equal(parsed.blocked, false);
  assert.equal(parsed.isWechatArticle, true);
  assert.equal(parsed.title, '在喧嚣里，种一片自己的“附近森林”');
  assert.equal(parsed.desc, '关于正念、教练与慢成长的一篇随笔 & 笔记');
  assert.equal(parsed.rawCoverUrl, 'https://mmbiz.qpic.cn/mmbiz_jpg/abc123/640?wx_fmt=jpeg');
  assert.equal(parsed.accountName, '山林笔记');
});

test('parseArticleHtml 识别微信环境异常验证页', () => {
  const html = '<html><head><title>环境异常</title></head><body>当前环境异常，完成验证后即可继续访问。</body></html>';
  const parsed = parseArticleHtml(html, 'https://mp.weixin.qq.com/s/blocked');
  assert.equal(parsed.blocked, true);
  assert.equal(parsed.title, '');
  assert.equal(parsed.rawCoverUrl, null);
});

test('封面图标按添加顺序取前两个不同平台，保留所有账号', () => {
  const list = sanitizeChannelList([
    { id: '1', platform: 'xiaoyuzhou', name: '百种蜕变' },
    { id: '2', platform: 'xiaoyuzhou', name: '随机漫步的进化' },
    { id: '3', platform: 'xiaohongshu', name: '山林笔记' },
    { id: '4', platform: 'wechat_mp', name: '青青有華' },
  ]);
  assert.deepEqual(coverChannelIcons([]), []);
  assert.deepEqual(coverChannelIcons(list.slice(0, 1)), ['xiaoyuzhou']);
  assert.deepEqual(coverChannelIcons(list.slice(0, 2)), ['xiaoyuzhou']);
  assert.deepEqual(coverChannelIcons(list), ['xiaoyuzhou', 'xiaohongshu']);
  assert.deepEqual(list.map(ch => ch.id), ['1', '2', '3', '4']);
});

test('summarizeChannelPlatforms 去重合并平台并控制长度', () => {
  const list = sanitizeChannelList([
    { id: '1', platform: 'wechat_mp', name: '青青有華' },
    { id: '2', platform: 'wechat_channels', name: '華青HuaQing' },
    { id: '3', platform: 'xiaohongshu', name: '生命教练.華青' },
    { id: '4', platform: 'xiaoyuzhou', name: '百种蜕变' },
    { id: '5', platform: 'xiaoyuzhou', name: '随机漫步的进化' },
  ]);
  assert.equal(summarizeChannelPlatforms(list), '公众号 · 视频号 · 小红书 · 小宇宙');
  assert.equal(summarizeChannelPlatforms(list, 2), '公众号 · 视频号 等');
});

test('channelActionLabel 返回自然人文操作词', () => {
  assert.equal(channelActionLabel({ platform: 'wechat_mp', url: '' }, true), '扫码关注');
  assert.equal(channelActionLabel({ platform: 'xiaoyuzhou', url: '' }, true), '扫码收听');
  assert.equal(channelActionLabel({ platform: 'wechat_channels', url: '' }, true), '扫码观看');
  assert.equal(channelActionLabel({ platform: 'wechat_mp', url: 'https://mp.weixin.qq.com/s/abc' }, false), '读代表文章');
  assert.equal(channelActionLabel({ platform: 'xiaohongshu', url: 'https://www.xiaohongshu.com/user/profile/abc' }, false), '去看看');
  assert.equal(channelActionLabel({ platform: 'wechat_channels', url: '' }, false), '查看名片');
});

test('有链接和二维码时，播客和独立站直接打开，公众号仍可扫码', () => {
  const podcast = { platform: 'xiaoyuzhou', url: 'https://www.xiaoyuzhoufm.com/podcast/abc' } as const;
  const website = { platform: 'website', url: 'https://example.com' } as const;
  const account = { platform: 'wechat_mp', url: 'https://mp.weixin.qq.com/s/abc' } as const;
  for (const hasQr of [true, false]) {
    assert.equal(shouldOpenChannelLink(podcast, hasQr), true);
    assert.equal(channelActionLabel(podcast, hasQr), '去收听');
    assert.equal(shouldOpenChannelLink(website, hasQr), true);
    assert.equal(channelActionLabel(website, hasQr), '访问网站');
    assert.equal(shouldOpenChannelLink({ ...podcast, url: '' }, hasQr), false);
  }
  assert.equal(shouldOpenChannelLink(account, false), true);
  assert.equal(shouldOpenChannelLink(account, true), false);
  assert.equal(channelActionLabel(account, true), '扫码关注');
});

test('isWorkDuplicatedByChannels 自动去重已配渠道但保留单篇公众号文章', () => {
  const channels = sanitizeChannelList([
    { id: '1', platform: 'wechat_mp', name: '青青有華', url: 'https://mp.weixin.qq.com/s/rep' },
    { id: '2', platform: 'xiaoyuzhou', name: '百种蜕变' },
  ]);
  assert.equal(isWorkDuplicatedByChannels({ title: '公众号：青青有華', url: '' }, channels), true);
  assert.equal(isWorkDuplicatedByChannels({ title: '播客 《百种蜕变》', url: '' }, channels), true);
  assert.equal(
    isWorkDuplicatedByChannels({ title: '一篇深度随笔', url: 'https://mp.weixin.qq.com/s/rep' }, channels),
    false,
  );
  assert.equal(isWorkDuplicatedByChannels({ title: '其他无关作品', url: '' }, channels), false);
});

test('同名的跨平台账号、独立作品和其他链接不随渠道隐藏', () => {
  const url = 'https://mp.weixin.qq.com/s/rep';
  const channels = sanitizeChannelList([{ platform: 'wechat_mp', name: '山林笔记', url }]);
  for (const title of ['播客《山林笔记》', '小红书：山林笔记', '山林笔记', '《山林笔记》']) {
    assert.equal(isWorkDuplicatedByChannels({ title }, channels), false, title);
  }
  assert.equal(isWorkDuplicatedByChannels({ title: '公众号：山林笔记', url }, channels), false);
  const podcast = sanitizeChannelList([{ platform: 'xiaoyuzhou', name: '山林笔记', url: 'https://www.xiaoyuzhoufm.com/podcast/1' }]);
  assert.equal(isWorkDuplicatedByChannels({ title: '播客《山林笔记》', url: podcast[0].url }, podcast), true);
  assert.equal(isWorkDuplicatedByChannels({ title: '播客《山林笔记》', url: 'https://www.xiaoyuzhoufm.com/episode/2' }, podcast), false);
});

test('旧渠道海报有独立二维码时保留，已带入同一张二维码时才隐藏', () => {
  const work = { title: '公众号：山林笔记', image_url: 'https://example.com/qr.png' };
  const account = { platform: 'wechat_mp', name: '山林笔记' };
  assert.equal(isWorkDuplicatedByChannels(work, sanitizeChannelList([account])), false);
  assert.equal(isWorkDuplicatedByChannels(work, sanitizeChannelList([{ ...account, qrUrl: 'https://example.com/other.png' }])), false);
  assert.equal(isWorkDuplicatedByChannels(work, sanitizeChannelList([{ ...account, qrUrl: work.image_url }])), true);
  const podcast = sanitizeChannelList([{
    platform: 'xiaoyuzhou', name: '山林笔记', url: 'https://www.xiaoyuzhoufm.com/podcast/1', qrUrl: work.image_url,
  }]);
  assert.equal(isWorkDuplicatedByChannels({ ...work, title: '播客《山林笔记》' }, podcast), false);
});
