import assert from 'node:assert/strict';
import test from 'node:test';
import {
  serializeCreatorCard,
  serializeSpaceView,
} from '../src/lib/miniapp/serialize.ts';
import type { SpaceEdits } from '../src/lib/space/edits.ts';
import type { PortraitResult } from '../src/lib/space/portrait.ts';
import { THEMES } from '../src/lib/space/themes.ts';
import type { SpaceSettings, VisibilityKey } from '../src/lib/space/types.ts';
import type { NodeCard } from '../src/lib/supabase.ts';

const baseTheme = THEMES[0];

const sampleNode: NodeCard = {
  id: '2d29cce2-c384-4b65-a3bc-3f84c9120824',
  name: 'Wendy',
  city: '上海',
  doing: '正在陪伴更多教练与正念练习者探索内在秩序。',
  topics: ['正念', '教练'],
  experience: 'ICF PCC 教练｜正念减压导师｜十年领导力发展\n一直在陪伴探索中的人建立温柔而稳定的连接。',
  offer: '一对一生命教练对话，与21天睡眠陪伴练习。',
  seeking: '寻找正在实践正念和教练共创的伙伴',
  product: '',
  wechat: 'secret_wx_123',
  email: 'secret@example.com',
  keywords: ['正念', '教练', '温柔连接'],
  avatar_url: 'https://example.supabase.co/storage/v1/object/public/avatars/wendy.jpg',
  interests: '散步、茶席、看山林纪录片',
  beauty: '「时刻」清晨窗前的一杯热茶\n\n「想创造或守护」让每个人在不评判的空间里慢慢生长',
  seed: '这是一颗还没公开的秘密种子，准备明年秋天做一场山林静修。',
  works: [
    {
      id: 'w1',
      title: '公众号：山林笔记',
      desc: '每周记录正念与教练随笔',
      created_at: '2026-06-01T00:00:00Z',
    },
  ],
};

const sampleSettings: SpaceSettings = {
  id: sampleNode.id!,
  published: true,
  publishedAt: '2026-09-01T00:00:00Z',
  slug: 'wendywu',
  previousSlugs: [],
  visibility: {
    knowing: 'public',
    path: 'public',
    offer: 'public',
    seed: 'members',
    wechat: 'members',
    email: 'self',
  },
  cardToken: 'token123',
  greetingsOpen: true,
  bookingsOpen: true,
  payQr: null,
  blocked: [],
  updatedAt: '2026-09-01T00:00:00Z',
};

const sampleResult: PortraitResult = {
  portrait: {
    essence: '温和而笃定',
    traits: [],
    uniqueness: null,
    aesthetic: {
      warmth: { value: 1, quote: null, counter: null },
      energy: { value: 0, quote: null, counter: null },
      texture: { value: 1, quote: null, counter: null },
      density: { value: 0, quote: null, counter: null },
    },
    feelings: ['温暖', '安静'],
  },
  draft: {
    tagline: '在喧嚣的世界里，一起回到清醒而温柔的此刻。',
    keywords: ['正念', '教练'],
    roles: ['正念冥想导师', 'ICF 教练导师', '十年企业观察者'],
    values: [
      {
        text: '不急着下判断的倾听',
        quote: { text: '让每个人在不评判的空间里慢慢生长', field: 'create' },
      },
      {
        text: '酝酿长久的山林实践',
        quote: { text: '准备明年秋天做一场山林静修', field: 'seed' },
      },
    ],
    services: [
      {
        title: '一对一正念教练',
        desc: '60 分钟深度探索与安住练习',
        format: '线上',
      },
    ],
    worksSplit: { w1: 'content' },
  },
  dropped: 0,
  humanCount: 4,
  sparse: false,
  model: 'test',
  generatedAt: '2026-09-01T00:00:00Z',
};

function publicVisible(): Record<VisibilityKey, boolean> {
  return {
    knowing: true,
    path: true,
    offer: true,
    seed: false,
    wechat: false,
    email: false,
  };
}

test('默认章节顺序为支持优先，并保留主人自定义章节顺序', () => {
  const defaultView = serializeSpaceView({
    node: sampleNode,
    settings: sampleSettings,
    result: sampleResult,
    edits: undefined,
    themeId: baseTheme.id,
    themeName: baseTheme.name,
    tokens: baseTheme.tokens,
    visible: publicVisible(),
    events: [],
    siteOrigin: 'https://nearby-forest.club',
  });
  assert.deepEqual(
    defaultView.chapters.map(c => c.id),
    ['offer', 'knowing', 'path'],
  );

  const customEdits: SpaceEdits = {
    order: ['knowing', 'path', 'offer'],
  };
  const customView = serializeSpaceView({
    node: sampleNode,
    settings: sampleSettings,
    result: sampleResult,
    edits: customEdits,
    themeId: baseTheme.id,
    themeName: baseTheme.name,
    tokens: baseTheme.tokens,
    visible: publicVisible(),
    events: [],
    siteOrigin: 'https://nearby-forest.club',
  });
  assert.deepEqual(
    customView.chapters.map(c => c.id),
    ['knowing', 'path', 'offer'],
  );
});

test('陌生访客视角不泄露微信号、邮箱、私密种子、故事和未公开的近期动态', () => {
  const edits: SpaceEdits = {
    coverRecent: { text: '尚未公开的草稿近况', visible: false },
    story: '不对外公开的生命故事全文',
  };
  const view = serializeSpaceView({
    node: sampleNode,
    settings: sampleSettings,
    result: sampleResult,
    edits,
    themeId: baseTheme.id,
    themeName: baseTheme.name,
    tokens: baseTheme.tokens,
    visible: publicVisible(),
    events: [],
    siteOrigin: 'https://nearby-forest.club',
  });

  assert.equal(view.cover.coverRecent, null);
  assert.equal(view.ending.seed, null);
  assert.equal(view.ending.story, null);
  assert.equal(view.ending.contacts.wechat, null);
  assert.equal(view.ending.contacts.email, null);
  assert.equal(view.ending.contactHint, '我的联系方式只给附近森林的成员看。');

  const serialized = JSON.stringify(view);
  assert.equal(serialized.includes('secret_wx_123'), false);
  assert.equal(serialized.includes('secret@example.com'), false);
  assert.equal(serialized.includes('尚未公开的草稿近况'), false);
  assert.equal(serialized.includes('不对外公开的生命故事全文'), false);

  const revealedEdits: SpaceEdits = {
    coverRecent: { text: '本周六晚八点共读', visible: true },
  };
  const revealedView = serializeSpaceView({
    node: sampleNode,
    settings: sampleSettings,
    result: sampleResult,
    edits: revealedEdits,
    themeId: baseTheme.id,
    themeName: baseTheme.name,
    tokens: baseTheme.tokens,
    visible: publicVisible(),
    events: [],
    siteOrigin: 'https://nearby-forest.club',
  });
  assert.equal(revealedView.cover.coverRecent, '本周六晚八点共读');
});

test('不可见的种子与经历不会通过 values 原话引用泄露给访客', () => {
  const view = serializeSpaceView({
    node: sampleNode,
    settings: sampleSettings,
    result: sampleResult,
    edits: undefined,
    themeId: baseTheme.id,
    themeName: baseTheme.name,
    tokens: baseTheme.tokens,
    visible: publicVisible(),
    events: [],
    siteOrigin: 'https://nearby-forest.club',
  });

  const knowing = view.chapters.find(c => c.id === 'knowing');
  assert.ok(knowing && knowing.id === 'knowing');
  const serialized = JSON.stringify(knowing);
  assert.equal(serialized.includes('准备明年秋天做一场山林静修'), false);
  assert.equal(serialized.includes('酝酿长久的山林实践'), false);
  assert.ok(knowing.values.some(v => v.text === '不急着下判断的倾听'));
});

test('path 板块设为不可见时，封面 nowLine 和作品经历全部隐藏', () => {
  const noTaglineResult: PortraitResult = {
    ...sampleResult,
    draft: { ...sampleResult.draft, tagline: '' },
  };
  const view = serializeSpaceView({
    node: sampleNode,
    settings: sampleSettings,
    result: noTaglineResult,
    edits: undefined,
    themeId: baseTheme.id,
    themeName: baseTheme.name,
    tokens: baseTheme.tokens,
    visible: { ...publicVisible(), path: false },
    events: [],
    siteOrigin: 'https://nearby-forest.club',
  });
  assert.equal(view.cover.nowLine, '');
  assert.equal(JSON.stringify(view).includes('公众号：山林笔记'), false);
  assert.equal(JSON.stringify(view).includes('正在陪伴更多教练与正念练习者'), false);
});

test('HEIC 与 HEIF 头像在列表卡片和空间详情中均过滤为空', () => {
  const heicNode: NodeCard = {
    ...sampleNode,
    avatar_url: 'https://example.supabase.co/storage/v1/object/public/avatars/photo.HEIC?v=1',
  };
  const card = serializeCreatorCard(heicNode, {
    themeId: baseTheme.id,
    tokens: baseTheme.tokens,
    focus: null,
    spaceHref: '/@wendywu',
  });
  assert.equal(card.avatarUrl, null);
  assert.equal(card.slug, 'wendywu');
  assert.equal(card.spacePublished, true);
  assert.equal(card.theme.edge, baseTheme.tokens.edge);
  assert.equal(card.theme.coverAlign, baseTheme.tokens.coverAlign);
  assert.equal(card.seeking, '寻找正在实践正念和教练共创的伙伴');
  assert.deepEqual(card.orbitTags, ['正念', '教练', '温柔连接']);

  const view = serializeSpaceView({
    node: heicNode,
    settings: sampleSettings,
    result: sampleResult,
    edits: undefined,
    themeId: baseTheme.id,
    themeName: baseTheme.name,
    tokens: baseTheme.tokens,
    visible: publicVisible(),
    events: [],
    siteOrigin: 'https://nearby-forest.club',
  });
  assert.equal(view.cover.avatarUrl, null);
});

test('自媒体渠道矩阵在空间与基础资料卡下均默认公开，并标记公众号文章与视频号 ID', () => {
  const nodeWithArticle: NodeCard = {
    ...sampleNode,
    works: [
      {
        id: 'wx1',
        title: '一篇公众号代表作',
        url: 'https://mp.weixin.qq.com/s/demoArticle',
        created_at: '2026-10-01T00:00:00Z',
      },
      {
        id: 'xhs1',
        title: '我的小红书合集',
        url: 'https://www.xiaohongshu.com/user/profile/123',
        created_at: '2026-10-02T00:00:00Z',
      },
    ],
  };
  const edits: SpaceEdits = {
    channels: [
      {
        id: 'ch_mp',
        platform: 'wechat_mp',
        name: '公众号：山林笔记',
        handle: 'shanlin_notes',
        note: '每周一篇正念笔记',
        url: 'https://mp.weixin.qq.com/s/demoArticle',
        articleTitle: '一篇公众号代表作',
        qrUrl: 'https://example.supabase.co/storage/v1/object/public/works/u1/channels/qr_1.png',
      },
      {
        id: 'ch_vid',
        platform: 'wechat_channels',
        name: '林间有风',
        handle: 'sphDemo123456',
        note: '',
        url: '',
        qrUrl: 'https://example.supabase.co/storage/v1/object/public/works/u1/channels/qr_2.jpg',
      },
    ],
  };

  for (const kind of ['space', 'profile'] as const) {
    const view = serializeSpaceView({
      node: nodeWithArticle,
      settings: sampleSettings,
      result: kind === 'space' ? sampleResult : null,
      edits,
      themeId: baseTheme.id,
      themeName: baseTheme.name,
      tokens: baseTheme.tokens,
      visible: publicVisible(),
      events: [],
      siteOrigin: 'https://nearby-forest.club',
      kind,
    });
    assert.equal(view.cover.channels.length, 2);
    assert.deepEqual(view.cover.channelIcons, ['wechat_mp', 'wechat_channels']);
    assert.equal(view.cover.channelPlatformsLine, '公众号 · 视频号');
    assert.equal(view.cover.channels[0].displayName, '山林笔记');
    assert.equal(view.cover.channels[0].actionLabel, '扫码关注');
    assert.equal(view.cover.channels[0].isWechatArticle, true);
    assert.equal(view.cover.channels[0].articleTitle, '一篇公众号代表作');
    assert.equal(view.cover.channels[1].articleTitle, undefined);
    assert.equal(view.cover.channels[0].platformLabel, '公众号');
    assert.equal(view.cover.channels[1].channelsFinderId, 'sphDemo123456');
    assert.equal(view.cover.channels[1].actionLabel, '扫码观看');

    const pathCh = view.chapters.find(c => c.id === 'path');
    assert.ok(pathCh && pathCh.id === 'path');
    const wxWork = [...pathCh.plates, ...pathCh.elsewhere].find(w => w.id === 'wx1');
    const xhsWork = [...pathCh.plates, ...pathCh.elsewhere].find(w => w.id === 'xhs1');
    assert.equal(wxWork?.isWechatArticle, true);
    assert.equal(wxWork?.platformLabel, '公众号文章');
    assert.equal(xhsWork?.isWechatArticle, false);
    assert.equal(xhsWork?.platformLabel, '小红书');
  }
});

test('我的活动按截止时间与同步开关分流到 open activities 与 pastActivities', () => {
  const nodeWithActivities: NodeCard = {
    ...sampleNode,
    works: [
      { id: 'act_open', title: '长期开放静修营', desc: '随时报名咨询', created_at: '2026-10-01T00:00:00Z' },
      { id: 'act_expired', title: '已结束秋季沙龙', desc: '往期回顾', created_at: '2026-09-01T00:00:00Z' },
      { id: 'act_off', title: '仅展示回顾营', desc: '关闭同步', created_at: '2026-08-01T00:00:00Z' },
    ],
  };
  const edits: SpaceEdits = {
    works: {
      state: 'edited',
      value: { act_open: 'activity', act_expired: 'activity', act_off: 'activity' },
    },
    activityMeta: {
      act_expired: { syncSquare: true, deadline: '2020-01-01' },
      act_off: { syncSquare: false, deadline: null },
    },
  };
  const view = serializeSpaceView({
    node: nodeWithActivities,
    settings: sampleSettings,
    result: sampleResult,
    edits,
    themeId: baseTheme.id,
    themeName: baseTheme.name,
    tokens: baseTheme.tokens,
    visible: publicVisible(),
    events: [],
    siteOrigin: 'https://nearby-forest.club',
  });
  const offer = view.chapters.find(c => c.id === 'offer');
  assert.ok(offer && offer.id === 'offer');
  assert.deepEqual(offer.activities.map(a => a.id), ['act_open']);
  assert.equal(offer.activities[0].isOpenActivity, true);
  assert.equal(offer.activities[0].statusLabel, '长期开放报名 · 可咨询');
  assert.equal(offer.activities[0].anchorId, 'act-act_open');
  assert.deepEqual(offer.pastActivities?.map(a => a.id), ['act_expired', 'act_off']);
});
