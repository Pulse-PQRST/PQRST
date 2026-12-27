/// <reference types="node" />
// 알림 계획 테스트 — `npm test`
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  baseTime,
  dailySlots,
  inQuiet,
  notifyWindow,
  planNotifications,
  type PlanSettings,
  streakSlots,
  toHHMM,
  toMin,
} from './notify-plan.ts';

const base: PlanSettings = { enabled: true, daily_count: 2, quiet: ['23:00', '08:00'], streak_nudge: true };
const now = new Date(2026, 11, 13, 7, 0); // 12/13 07:00 (기기 시간대)
const win = notifyWindow(base.quiet);
const slots = (n: number, studyAt: string | null) =>
  dailySlots(n, baseTime(studyAt ? [toMin(studyAt), toMin(studyAt), toMin(studyAt)] : [], win), win).map(toHHMM);

test('window: quiet end ~ 21:00; quiet starting earlier cuts it', () => {
  assert.deepEqual(win, { start: toMin('08:00'), end: toMin('21:00') });
  assert.deepEqual(notifyWindow(['19:00', '08:00']), { start: toMin('08:00'), end: toMin('19:00') });
  // 시작과 끝이 같으면 막는 시간이 없지만 밤에는 보내지 않는다
  assert.deepEqual(notifyWindow(['23:00', '23:00']), win);
});

test('feedback table (window 08:00–21:00)', () => {
  // 기록 없음 → 19:30
  assert.deepEqual(slots(1, null), ['19:30']);
  assert.deepEqual(slots(2, null), ['13:45', '19:30']);
  assert.deepEqual(slots(3, null), ['11:50', '15:40', '19:30']);
  // 평소 12:00
  assert.deepEqual(slots(1, '12:00'), ['12:00']);
  assert.deepEqual(slots(2, '12:00'), ['12:00', '16:30']);
  assert.deepEqual(slots(3, '12:00'), ['12:00', '15:00', '18:00']);
  // 평소 23:00 → 20:00
  assert.deepEqual(slots(1, '23:00'), ['20:00']);
  assert.deepEqual(slots(2, '23:00'), ['14:00', '20:00']);
  assert.deepEqual(slots(3, '23:00'), ['12:00', '16:00', '20:00']);
});

test('base: <3 study days → 19:30; before window → window start; median of days', () => {
  assert.equal(toHHMM(baseTime([toMin('10:00'), toMin('11:00')], win)), '19:30');
  assert.equal(toHHMM(baseTime([toMin('07:00'), toMin('07:00'), toMin('07:10')], win)), '08:00');
  assert.equal(toHHMM(baseTime([toMin('09:00'), toMin('13:00'), toMin('22:00')], win)), '13:00');
  // 방해 금지가 19:00부터면 구간이 19:00까지 → 평소 19:30은 18:00
  const w = notifyWindow(['19:00', '08:00']);
  assert.equal(toHHMM(baseTime([], w)), '18:00');
});

test('5 a day keeps at least 2h between notifications', () => {
  for (const at of [null, '12:00', '14:30', '23:00']) {
    const s = slots(5, at).map(toMin);
    assert.ok(s.length >= 1 && s.length <= 5);
    for (let i = 1; i < s.length; i++) assert.ok(s[i] - s[i - 1] >= 120, `${at}: ${s.map(toHHMM)}`);
  }
  // 구간이 짧으면 횟수는 상한일 뿐 — 줄어듦
  const short = notifyWindow(['12:00', '08:00']);
  assert.ok(dailySlots(5, baseTime([], short), short).length <= 2);
});

test('studied today → no more regular notifications today; backlog ≥ 30 → just one', () => {
  const p = (studiedToday: boolean, dueCount: number) =>
    planNotifications({
      now,
      settings: base,
      dailyStarts: [],
      studiedToday,
      streakAtRisk: false,
      streak: 0,
      dueCount,
      nextDue: now,
      expressions: ['papel'],
    }).filter((x) => x.kind === 'expression' && x.date.getDate() === 13);
  assert.equal(p(false, 5).length, 2);
  assert.equal(p(true, 0).length, 0);
  assert.equal(p(true, 30).length, 1);
});

test('regular: 7 days × count, expressions rotate, disabled → none', () => {
  const plan = planNotifications({
    now,
    settings: { ...base, daily_count: 3 },
    dailyStarts: [],
    studiedToday: false,
    streakAtRisk: false,
    streak: 0,
    dueCount: 5,
    nextDue: now,
    expressions: ['papel', 'banco'],
  });
  assert.equal(plan.length, 21);
  assert.equal(plan[0].title, 'papel, 기억나시나요?');
  assert.equal(plan[1].title, 'banco, 기억나시나요?');
  assert.equal(
    planNotifications({ now, settings: { ...base, enabled: false }, dailyStarts: [], studiedToday: false, streakAtRisk: true, streak: 5, dueCount: 5, nextDue: now, expressions: ['x'] }).length,
    0,
  );
});

test('streak: 21:00 · 22:30 · 23:30; if quiet hits any, only one 30 min before quiet starts', () => {
  assert.deepEqual(streakSlots(['00:00', '08:00'], 5).map((s) => s.time), ['21:00', '22:30', '23:30']);
  // 기본 방해 금지 23:00 → 22:30 한 번만
  assert.deepEqual(streakSlots(['23:00', '08:00'], 5).map((s) => s.time), ['22:30']);
  // 방해 금지 22:00 → 21:30 한 번만 (피드백 문서 예시)
  assert.deepEqual(streakSlots(['22:00', '08:00'], 5).map((s) => s.time), ['21:30']);
  assert.equal(inQuiet('21:30', ['22:00', '08:00']), false);
  assert.match(streakSlots(['00:00', '08:00'], 7)[1].title, /7일 연속학습/);
});

test('streak: only ≥3 days, today only if not studied and at risk; tomorrow if studied; toggle off → none', () => {
  const p = (over: Partial<Parameters<typeof planNotifications>[0]>) =>
    planNotifications({
      now,
      settings: base,
      dailyStarts: [],
      studiedToday: false,
      streakAtRisk: true,
      streak: 3,
      dueCount: 0,
      nextDue: null,
      expressions: [],
      ...over,
    }).filter((x) => x.kind === 'streak');
  // 기본 방해 금지(23:00~)라 22:30 한 번
  assert.deepEqual(p({}).map((x) => [x.date.getDate(), x.date.getHours(), x.date.getMinutes()]), [[13, 22, 30]]);
  assert.equal(p({ settings: { ...base, quiet: ['00:30', '08:00'] } }).length, 3);
  assert.equal(p({ streak: 2 }).length, 0);
  assert.equal(p({ streakAtRisk: false }).length, 0);
  assert.ok(p({ studiedToday: true }).every((x) => x.date.getDate() === 14));
  assert.equal(p({ settings: { ...base, streak_nudge: false } }).length, 0);
});

test('days without cards: one streak notification replaces the regular ones', () => {
  const p = (dueCount: number, nextDue: Date | null, over: Partial<Parameters<typeof planNotifications>[0]> = {}) =>
    planNotifications({
      now, settings: base, dailyStarts: [], studiedToday: false, streakAtRisk: true, streak: 5, dueCount, nextDue, expressions: ['papel'], ...over,
    });
  const days = (x: ReturnType<typeof p>) => [...new Set(x.filter((n) => n.kind === 'expression').map((n) => n.date.getDate()))];
  // 3일 뒤(16일)가 첫 기한 → 16일부터
  const plan = p(0, new Date(2026, 11, 16, 15, 0));
  assert.deepEqual(days(plan), [16, 17, 18, 19]);
  // 13~15일은 기준 시각(19:30)에 한 번씩, 13일은 밤의 Streak 지키기(22:30)도 그대로
  const streak = (x: ReturnType<typeof p>) =>
    x.filter((n) => n.kind === 'streak').map((n) => `${n.date.getDate()} ${toHHMM(n.date.getHours() * 60 + n.date.getMinutes())} ${n.title}`);
  assert.deepEqual(streak(plan), [
    '13 19:30 연속 5일째, 오늘도 이어가요',
    '13 22:30 5일 연속학습이 곧 끊겨요',
    '14 19:30 오늘은 한 문제면 충분해요',
    '15 19:30 오늘은 한 문제면 충분해요',
  ]);
  const later = new Date(2026, 11, 16, 15, 0);
  // 오늘 이미 학습했으면 내일부터
  assert.deepEqual(streak(p(0, later, { studiedToday: true, streakAtRisk: false })), [
    '14 19:30 연속 5일째, 오늘도 이어가요',
    '14 22:30 5일 연속학습이 곧 끊겨요',
    '15 19:30 오늘은 한 문제면 충분해요',
  ]);
  // Streak 알림을 껐거나 저장한 카드가 없으면 없음
  assert.deepEqual(streak(p(0, later, { settings: { ...base, streak_nudge: false } })), []);
  assert.equal(streak(p(0, null)).length, 1);
  assert.deepEqual(days(p(0, null)), []);
  // 오늘 끝낸 카드만 기한이 지났으면 내일부터
  assert.deepEqual(days(p(0, now))[0], 14);
});

test('nothing is ever planned inside quiet hours, whatever the setting', () => {
  for (let s = 0; s < 1440; s += 30)
    for (let e = 0; e < 1440; e += 15)
      for (const start of [null, 5, 430, 790, 1435]) {
        const quiet: [string, string] = [toHHMM(s), toHHMM(e)];
        const plan = planNotifications({
          now: new Date(2026, 11, 13),
          settings: { ...base, daily_count: 5, quiet },
          dailyStarts: start === null ? [] : [start, start, start],
          studiedToday: false,
          streakAtRisk: true,
          streak: 5,
          dueCount: 5,
          nextDue: new Date(2026, 11, 12),
          expressions: ['a', 'b'],
        });
        assert.ok(plan.some((p) => p.kind === 'expression'));
        const hit = plan.find((p) => inQuiet(toHHMM(p.date.getHours() * 60 + p.date.getMinutes()), quiet));
        assert.equal(hit, undefined, `${quiet} ${start}`);
      }
});

test('밤의 Streak 지키기와 1시간 안에 겹치는 알림은 보내지 않는다', () => {
  const times = (quiet: [string, string], over: Partial<Parameters<typeof planNotifications>[0]> = {}) =>
    planNotifications({
      now,
      settings: { ...base, quiet },
      dailyStarts: [],
      studiedToday: false,
      streakAtRisk: true,
      streak: 5,
      dueCount: 0,
      nextDue: new Date(2026, 11, 16),
      expressions: ['papel'],
      ...over,
    })
      .filter((x) => x.date.getDate() === 13)
      .map((x) => `${x.kind} ${toHHMM(x.date.getHours() * 60 + x.date.getMinutes())}`);
  // 방해 금지가 20:00에 시작하면 기준 알림 19:00, 지키기 19:30 → 지키기만
  assert.deepEqual(times(['20:00', '08:00']), ['streak 19:30']);
  // 풀 카드가 있는 날도 같다. 떨어져 있는 앞의 알림은 그대로
  assert.deepEqual(times(['20:00', '08:00'], { dueCount: 5 }).filter((x) => x > 'expression 18:30' && x < 'streak'), []);
  assert.ok(times(['20:00', '08:00'], { dueCount: 5 }).includes('streak 19:30'));
  // 1시간 넘게 떨어져 있으면 둘 다
  assert.deepEqual(times(['23:00', '08:00']), ['streak 19:30', 'streak 22:30']);
});
