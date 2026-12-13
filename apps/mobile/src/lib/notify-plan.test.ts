/// <reference types="node" />
// 알림 계획 — `npm test` (plan.md §12-D)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dailyTimes, inQuiet, outOfQuiet, planNotifications, type PlanSettings } from './notify-plan.ts';

const base: PlanSettings = { enabled: true, auto_time: true, times: [], nudge_time: '21:00', quiet: null };
const now = new Date(2026, 11, 13, 9, 0); // 12/13 09:00 (기기 시간대)

test('no quiet hours by default — 23:30 stays 23:30', () => {
  assert.deepEqual(dailyTimes({ ...base, times: ['23:30'] }, '20:00'), ['20:00', '23:30']);
});

test('quiet hours (overnight) move times to the end, nudge skipped', () => {
  const q: [string, string] = ['23:00', '08:00'];
  assert.equal(inQuiet('23:30', q), true);
  assert.equal(inQuiet('07:59', q), true);
  assert.equal(inQuiet('08:00', q), false);
  assert.equal(outOfQuiet('02:00', q), '08:00');
  const plan = planNotifications({
    now,
    settings: { ...base, quiet: ['20:00', '22:00'], times: ['20:30'] },
    autoTime: '07:00',
    studiedToday: false,
    streak: 3,
    expressions: ['papel'],
  });
  assert.equal(plan.filter((p) => p.kind === 'nudge').length, 0, '21:00 nudge falls in quiet → skipped');
  assert.ok(plan.some((p) => p.date.getHours() === 22 && p.date.getMinutes() === 0), '20:30 moved to 22:00');
});

test('auto off + custom times: one per time per day, different expression each time', () => {
  const plan = planNotifications({
    now,
    settings: { ...base, auto_time: false, times: ['12:00', '18:30'] },
    autoTime: '20:00',
    studiedToday: false,
    streak: 0,
    expressions: ['a', 'b', 'c'],
  });
  const expr = plan.filter((p) => p.kind === 'expression');
  assert.equal(expr.length, 14);
  assert.deepEqual(expr.slice(0, 3).map((p) => p.title), ['a, 기억나시나요?', 'b, 기억나시나요?', 'c, 기억나시나요?']);
  assert.ok(plan.length <= 64);
});

test('studied today → nothing left today; disabled → nothing', () => {
  const plan = planNotifications({
    now,
    settings: { ...base, times: ['12:00'] },
    autoTime: '20:00',
    studiedToday: true,
    streak: 2,
    expressions: ['a'],
  });
  assert.ok(plan.every((p) => p.date.getDate() !== 13));
  assert.equal(planNotifications({ now, settings: { ...base, enabled: false }, autoTime: '20:00', studiedToday: false, streak: 0, expressions: ['a'] }).length, 0);
});

test('max load stays under the iOS 64 pending limit', () => {
  const plan = planNotifications({
    now: new Date(2026, 11, 13, 0, 1),
    settings: { ...base, times: ['07:00', '09:00', '12:00', '15:00', '18:00'] },
    autoTime: '20:00',
    studiedToday: false,
    streak: 1,
    expressions: ['a', 'b'],
  });
  assert.equal(plan.length, 44);
});
