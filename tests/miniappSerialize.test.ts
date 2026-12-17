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
