import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activityAnchor,
  activityDeadlineDateInput,
  inferActivityMode,
  isActivityOpen,
  isWorksConfirmedForSquare,
  parseActivityDeadlineMs,
  sanitizeActivityMetaMap,
} from '../src/lib/space/edits.ts';

test('parseActivityDeadlineMs: 空值返回 null，YYYY-MM-DD 按北京时间当天结束解析，非法日期返回 null', () => {
  assert.equal(parseActivityDeadlineMs(undefined), null);
  assert.equal(parseActivityDeadlineMs(null), null);
  assert.equal(parseActivityDeadlineMs('   '), null);
  assert.equal(parseActivityDeadlineMs('2026-02-31'), null);
  assert.equal(parseActivityDeadlineMs('2026-13-01'), null);
  assert.equal(parseActivityDeadlineMs('not-a-date'), null);

  const ms = parseActivityDeadlineMs('2026-12-31');
  assert.ok(ms !== null);
  // 北京时间 2026-12-31 23:59:59.999 对应 UTC 2026-12-31T15:59:59.999Z
  assert.equal(new Date(ms).toISOString(), '2026-12-31T15:59:59.999Z');
  assert.equal(activityDeadlineDateInput('2026-12-31T15:59:59.999Z'), '2026-12-31');
});

test('isActivityOpen: 默认长期开放，关闭同步或过期后变为 false', () => {
  const now = Date.parse('2026-12-27T04:00:00.000Z');
  assert.equal(isActivityOpen(undefined, now), true);
  assert.equal(isActivityOpen({}, now), true);
  assert.equal(isActivityOpen({ syncSquare: true, deadline: null }, now), true);
  assert.equal(isActivityOpen({ syncSquare: false, deadline: null }, now), false);
  assert.equal(isActivityOpen({ syncSquare: true, deadline: '2026-12-27' }, now), true);
  assert.equal(isActivityOpen({ syncSquare: true, deadline: '2026-12-26' }, now), false);
});

test('isWorksConfirmedForSquare: 仅确认或手动保存过的分组才同步社区广场', () => {
  assert.equal(isWorksConfirmedForSquare('confirmed'), true);
  assert.equal(isWorksConfirmedForSquare('edited'), true);
  assert.equal(isWorksConfirmedForSquare('ai'), false);
  assert.equal(isWorksConfirmedForSquare('hidden'), false);
  assert.equal(isWorksConfirmedForSquare('none'), false);
});

test('activityAnchor: 同时间戳前缀的真实 workId 生成互不冲突的锚点', () => {
  const a = activityAnchor('w_mrhll0j2onwc3b');
  const b = activityAnchor('w_mrhll0j25nra44');
  assert.equal(a, 'act-w_mrhll0j2onwc3b');
  assert.equal(b, 'act-w_mrhll0j25nra44');
  assert.notEqual(a, b);
});

test('inferActivityMode: 优先使用显式设置，否则根据标题与简介识别', () => {
  assert.equal(inferActivityMode({ title: '任意标题' }, { mode: 'online' }), 'online');
  assert.equal(inferActivityMode({ title: '莫干山正念止语静修营' }), 'offline');
  assert.equal(inferActivityMode({ title: '线上读书会', desc: '腾讯会议共读' }), 'online');
  assert.equal(inferActivityMode({ title: '共创沙龙', desc: '支持线上与线下参与' }), 'both');
  assert.equal(inferActivityMode({ title: '播客《百种蜕变》' }), 'both');
});

test('sanitizeActivityMetaMap: 过滤未知 workId、清洗非法日期与超长地点', () => {
  const valid = new Set(['w1', 'w2']);
  const out = sanitizeActivityMetaMap({
    w1: { syncSquare: false, deadline: '2026-02-31', mode: 'offline', place: '  杭州\n莫干山  ' },
    w2: { deadline: '2027-01-15', mode: 'invalid', place: 'a'.repeat(60) },
    unknown: { syncSquare: true },
  }, valid);
  assert.deepEqual(out, {
    w1: { syncSquare: false, deadline: null, mode: 'offline', place: '杭州 莫干山' },
    w2: { syncSquare: true, deadline: '2027-01-15', place: 'a'.repeat(40) },
  });
});
