import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLASSIC_PROMPT_DECKS,
  buildPromptCacheKey,
  getClassicPromptDeck,
  normalizeGeneratedPromptCards,
  parseMemoryTakeaway,
  serializeMemoryTakeaway,
} from '../src/lib/philCoachPrompts.ts';

test('parseMemoryTakeaway 兼容存量单行文本与 Obsidian 双行微行动格式', () => {
  assert.deepEqual(parseMemoryTakeaway(''), { insight: '', todo: '', todoDone: false });
  assert.deepEqual(parseMemoryTakeaway(null), { insight: '', todo: '', todoDone: false });

  assert.deepEqual(parseMemoryTakeaway('我发现自己只是怕不够完美才拖延'), {
    insight: '我发现自己只是怕不够完美才拖延',
    todo: '',
    todoDone: false,
  });

  assert.deepEqual(parseMemoryTakeaway('我需要给自己留一点喘息\n[ ] 今晚 11 点前放下手机'), {
    insight: '我需要给自己留一点喘息',
    todo: '今晚 11 点前放下手机',
    todoDone: false,
  });

  assert.deepEqual(parseMemoryTakeaway('允许自己慢一点\n[x] 给老朋友发了一条消息'), {
    insight: '允许自己慢一点',
    todo: '给老朋友发了一条消息',
    todoDone: true,
  });

  assert.deepEqual(parseMemoryTakeaway('允许自己慢一点\n[X] Done task'), {
    insight: '允许自己慢一点',
    todo: 'Done task',
    todoDone: true,
  });
});

test('serializeMemoryTakeaway 清理换行并按有无微行动输出', () => {
  assert.equal(
    serializeMemoryTakeaway({ insight: '第一行\n第二行', todo: '' }),
    '第一行 第二行',
  );
  assert.equal(
    serializeMemoryTakeaway({ insight: '看见卡点', todo: '明天午休走 10 分钟', todoDone: false }),
    '看见卡点\n[ ] 明天午休走 10 分钟',
  );
  assert.equal(
    serializeMemoryTakeaway({ insight: '看见卡点', todo: '明天午休走 10 分钟', todoDone: true }),
    '看见卡点\n[x] 明天午休走 10 分钟',
  );
});

test('CLASSIC_PROMPT_DECKS 中英文四条小径各 5 张，且每张均为单一问句', () => {
  const paths = ['heard', 'untangle', 'choice', 'mirror'] as const;
  for (const locale of ['zh', 'en'] as const) {
    for (const pathId of paths) {
      const deck = getClassicPromptDeck(pathId, locale);
      assert.equal(deck.length, 5, `${locale}.${pathId} should have 5 cards`);
      for (const card of deck) {
        assert.ok(card.id.length > 0);
        assert.equal(card.pathId, pathId);
        assert.ok(card.question.length >= 10, `short question in ${card.id}`);
        assert.ok(card.subHint.length >= 8, `short subHint in ${card.id}`);
        const qMarks = (card.question.match(/[?？]/g) || []).length;
        assert.equal(qMarks, 1, `${locale}.${card.id} should have exactly 1 question mark, got ${qMarks}`);
      }
    }
  }
  assert.equal(Object.keys(CLASSIC_PROMPT_DECKS.zh).length, 4);
  assert.equal(Object.keys(CLASSIC_PROMPT_DECKS.en).length, 4);
});

test('normalizeGeneratedPromptCards 过滤非法项、兜底 pathId 并最多保留 3 张', () => {
  const cards = normalizeGeneratedPromptCards([
    null,
    { question: '短' },
    { badge: '回访小行动', pathId: 'untangle', question: '前几天想试试早睡，这几天下来是什么感觉？', subHint: '不用管做没做到' },
    { badge: '呼应种子', pathId: 'invalid-path', question: '那颗想慢下来的种子最近有什么动静？', subHint: '说说此刻就好' },
    { badge: '今日松绑', pathId: 'heard', question: '今天最想先放下的一个念头是什么？', subHint: '想到哪写到哪' },
    { badge: '多余', pathId: 'open', question: '这张应该被截断掉不应出现？', subHint: 'extra' },
  ]);
  assert.equal(cards.length, 3);
  assert.equal(cards[0].pathId, 'untangle');
  assert.equal(cards[1].pathId, 'open');
  assert.equal(cards[2].pathId, 'heard');
});

test('buildPromptCacheKey 随新记忆或 Todo 勾选态变化而失效刷新', () => {
  const k1 = buildPromptCacheKey({
    memberId: 'u1',
    locale: 'zh',
    day: '2026-12-20',
    memories: [{ id: 'mem-1111', takeaway: '觉察\n[ ] 早睡', path_id: 'heard' }],
  });
  const k2 = buildPromptCacheKey({
    memberId: 'u1',
    locale: 'zh',
    day: '2026-12-20',
    memories: [{ id: 'mem-1111', takeaway: '觉察\n[x] 早睡', path_id: 'heard' }],
  });
  const k3 = buildPromptCacheKey({
    memberId: 'u1',
    locale: 'zh',
    day: '2026-12-20',
    memories: [
      { id: 'mem-2222', takeaway: '新觉察', path_id: 'open' },
      { id: 'mem-1111', takeaway: '觉察\n[x] 早睡', path_id: 'heard' },
    ],
  });
  assert.notEqual(k1, k2);
  assert.notEqual(k2, k3);
});
