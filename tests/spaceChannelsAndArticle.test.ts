import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cleanChannelDisplayName,
  detectPlatformFromUrl,
  isChannelsFinderId,
  isWechatArticleUrl,
  sanitizeChannelList,
} from '../src/lib/space/channels.ts';
import { parseArticleHtml } from '../src/lib/wechatArticleMeta.ts';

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

test('cleanChannelDisplayName 去除与平台标签重复的前缀', () => {
  assert.equal(cleanChannelDisplayName('wechat_mp', '公众号：山林笔记'), '山林笔记');
  assert.equal(cleanChannelDisplayName('wechat_mp', '微信公众号 -「林间观察」'), '林间观察');
  assert.equal(cleanChannelDisplayName('xiaohongshu', '小红书：Rowan慢生活'), 'Rowan慢生活');
  assert.equal(cleanChannelDisplayName('wechat_channels', '林间有风'), '林间有风');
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
