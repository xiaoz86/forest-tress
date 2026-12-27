import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activityAnchor,
  activityDeadlineDateInput,
  inferActivityMode,
  isActivityConfirmedForSquare,
  isActivityOpen,
  isWorksConfirmedForSquare,
  parseActivityDeadlineMs,
  parseBookingIntent,
  sanitizeActivityMetaMap,
} from '../src/lib/space/edits.ts';
import { formatEventDay } from '../src/lib/space/eventTime.ts';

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

test('isActivityConfirmedForSquare: 逐条校验已保存分组，防止未确认 AI 活动草稿误入广场', () => {
  assert.equal(isActivityConfirmedForSquare(undefined, 'w1'), false);
  assert.equal(isActivityConfirmedForSquare({ works: { state: 'hidden' } }, 'w1'), false);
  assert.equal(isActivityConfirmedForSquare({ works: { state: 'edited', value: { w2: 'work' } } }, 'w1'), false);
  assert.equal(isActivityConfirmedForSquare({ works: { state: 'edited', value: { w1: 'work' } } }, 'w1'), false);
  assert.equal(isActivityConfirmedForSquare({ works: { state: 'confirmed', value: { w1: 'activity' } } }, 'w1'), true);
  assert.equal(isActivityConfirmedForSquare({ works: { state: 'edited', value: { w1: 'activity' } } }, 'w1'), true);
});

test('parseBookingIntent: 剥离 [活动报名] 与 [活动咨询] 前缀并识别意图类型', () => {
  assert.deepEqual(parseBookingIntent('[活动报名] 周末班'), {
    kind: 'activity_signup',
    badgeLabel: '活动报名',
    cleanPreferred: '周末班',
  });
  assert.deepEqual(parseBookingIntent('[活动咨询]'), {
    kind: 'activity_consult',
    badgeLabel: '活动咨询',
    cleanPreferred: '',
  });
  assert.deepEqual(parseBookingIntent('  [活动咨询]   周三晚上微信聊 '), {
    kind: 'activity_consult',
    badgeLabel: '活动咨询',
    cleanPreferred: '周三晚上微信聊',
  });
  assert.deepEqual(parseBookingIntent('下周二下午'), {
    kind: 'service',
    badgeLabel: null,
    cleanPreferred: '下周二下午',
  });
  assert.deepEqual(parseBookingIntent(null), {
    kind: 'service',
    badgeLabel: null,
    cleanPreferred: '',
  });
});

test('formatEventDay: 按北京时间输出不含时分的日期，跨年带上年份', () => {
  const now = Date.parse('2026-12-27T04:00:00.000Z');
  assert.equal(formatEventDay('2026-12-31T15:59:59.999Z', now, false), '12月31日 周四');
  assert.equal(formatEventDay('2026-12-31T15:59:59.999Z', now, true), 'Thu, Dec 31');
  assert.equal(formatEventDay('2027-01-05T15:59:59.999Z', now, false), '2027年1月5日 周二');
  assert.equal(formatEventDay('invalid', now, false), '');
});
