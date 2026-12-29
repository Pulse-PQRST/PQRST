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
  // 7일 × 3 + 7일째 마지막 인사
  assert.equal(plan.length, 22);
  assert.match(plan[0].title + plan[0].body, /papel/);
  assert.match(plan[1].title + plan[1].body, /banco/);
  assert.equal(
    planNotifications({ now, settings: { ...base, enabled: false }, dailyStarts: [], studiedToday: false, streakAtRisk: true, streak: 5, dueCount: 5, nextDue: now, expressions: ['x'] }).length,
    0,
  );
});

test('streak: 21:00 · 22:00 · 23:00; quiet drops the ones it hits, 5 min early at its start, one 30 min before if all are hit', () => {
  assert.deepEqual(streakSlots(['00:00', '08:00'], 5, now).map((s) => s.time), ['21:00', '22:00', '23:00', '23:50']);
  // 23:50은 방해 금지가 아닐 때만. 바로 그때 시작해도 당기지 않는다
  assert.deepEqual(streakSlots(['23:50', '08:00'], 5, now).map((s) => s.time), ['21:00', '22:00', '23:00']);
  assert.deepEqual(streakSlots(['23:30', '08:00'], 5, now).map((s) => s.time), ['21:00', '22:00', '23:00']);
  // 저녁에만 막아 두면 그 앞에 한 번, 23:50에 한 번
  assert.deepEqual(streakSlots(['20:00', '23:30'], 5, now).map((s) => s.copy.split('-')[0] + ' ' + s.time), ['streak2 19:30', 'streak4 23:50']);
  // 기본 방해 금지 23:00 → 마지막만 22:55
  assert.deepEqual(streakSlots(['23:00', '08:00'], 5, now).map((s) => s.time), ['21:00', '22:00', '22:55']);
  assert.deepEqual(streakSlots(['21:30', '08:00'], 5, now).map((s) => s.time), ['21:00']);
  // 21시부터면 21시 것만 20:55로
  assert.deepEqual(streakSlots(['21:00', '08:00'], 5, now).map((s) => s.time), ['20:55']);
  // 셋 다 걸리면 30분 전에 한 번
  assert.deepEqual(streakSlots(['20:00', '08:00'], 5, now).map((s) => s.time), ['19:30']);
  // 낮에 걸어 둔 방해 금지는 밤 알림과 상관없다
  assert.deepEqual(streakSlots(['13:00', '15:00'], 5, now).map((s) => s.time), ['21:00', '22:00', '23:00', '23:50']);
  assert.deepEqual(streakSlots(['22:00', '08:00'], 5, now).map((s) => s.time), ['21:00', '21:55']);
  assert.equal(inQuiet('21:30', ['22:00', '08:00']), false);
  assert.match(JSON.stringify(streakSlots(['00:00', '08:00'], 7, now)[1]), /7일/);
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
  // 기본 방해 금지(23:00~)라 마지막은 22:55
  assert.deepEqual(p({}).map((x) => [x.date.getDate(), x.date.getHours(), x.date.getMinutes()]), [[13, 21, 0], [13, 22, 0], [13, 22, 55]]);
  assert.equal(p({ settings: { ...base, quiet: ['00:30', '08:00'] } }).length, 4);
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
  const days = (x: ReturnType<typeof p>) => [...new Set(x.filter((n) => n.kind === 'expression' && n.copy !== 'away7-0').map((n) => n.date.getDate()))];
  // 3일 뒤(16일)가 첫 기한 → 16일부터
  const plan = p(0, new Date(2026, 11, 16, 15, 0));
  assert.deepEqual(days(plan), [16, 17, 18, 19]);
  // 13~15일은 기준 시각(19:30)에 한 번씩, 13일은 밤의 Streak 지키기(21:00~)도 그대로
  const streak = (x: ReturnType<typeof p>) =>
    x.filter((n) => n.kind === 'streak').map((n) => `${n.date.getDate()} ${toHHMM(n.date.getHours() * 60 + n.date.getMinutes())} ${n.copy.split('-')[0]}`);
  assert.deepEqual(streak(plan), [
    '13 19:30 rest',
    '13 21:00 streak1',
    '13 22:00 streak2',
    '13 22:55 streak3',
    '14 19:30 restStart',
    '15 19:30 restStart',
  ]);
  const later = new Date(2026, 11, 16, 15, 0);
  // 오늘 이미 학습했으면 내일부터
  assert.deepEqual(streak(p(0, later, { studiedToday: true, streakAtRisk: false })), [
    '14 19:30 rest',
    '14 21:00 streak1',
    '14 22:00 streak2',
    '14 22:55 streak3',
    '15 19:30 restStart',
  ]);
  // Streak 알림을 껐거나 저장한 카드가 없으면 없음
  assert.deepEqual(streak(p(0, later, { settings: { ...base, streak_nudge: false } })), []);
  assert.equal(streak(p(0, null)).length, 3); // 밤의 Streak 지키기만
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
  assert.deepEqual(times(['23:00', '08:00']), ['streak 19:30', 'streak 21:00', 'streak 22:00', 'streak 22:55']);
});

const week = (over: Partial<Parameters<typeof planNotifications>[0]> = {}) =>
  planNotifications({
    now,
    settings: { ...base, daily_count: 3 },
    dailyStarts: [],
    studiedToday: false,
    streakAtRisk: false,
    streak: 0,
    dueCount: 5,
    nextDue: now,
    expressions: ['papel', 'banco', 'mesa'],
    ...over,
  });

test('문구: 이어지는 알림끼리 겹치지 않고, 앱을 열어 다시 예약해도 처음 문구로 돌아가지 않는다', () => {
  for (const daily_count of [2, 3, 4, 5]) {
    const copies = week({ settings: { ...base, daily_count } }).map((x) => x.copy);
    for (let i = 1; i < copies.length; i++) assert.notEqual(copies[i], copies[i - 1], `${daily_count}: ${copies}`);
  }
  // 날마다 앱을 여는 사람이 한 달 동안 받는 문구
  const seen: string[] = [];
  for (let d = 0; d < 30; d++) {
    const day = new Date(2026, 11, 13 + d, 7, 0);
    seen.push(...week({ now: day, nextDue: day }).filter((x) => x.date.getDate() === day.getDate()).map((x) => x.copy));
  }
  assert.equal(seen.length, 90);
  assert.equal(new Set(seen.filter((x) => x.startsWith('review'))).size, 12);
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
});

test('문구: 며칠 안 열면 2일·4일째 기준 시각에 그 문구, 7일째가 마지막', () => {
  const plan = week();
  const away = plan.filter((x) => x.copy.startsWith('away')).map((x) => `${x.date.getDate()} ${x.date.getHours()}:${x.date.getMinutes()} ${x.copy.split('-')[0]}`);
  assert.deepEqual(away, ['15 19:30 away2', '17 19:30 away4', '20 19:30 away7']);
  assert.equal(plan.at(-1)?.copy, 'away7-0');
  // 저장한 표현이 없으면 인사도 없다
  assert.deepEqual(week({ expressions: [], nextDue: null, dueCount: 0 }), []);
});

test('문구: 하루 더 하면 7일이 되는 날은 제목으로 알리고, 22시부터는 재촉 문구 그대로', () => {
  const night = (n: number) => streakSlots(['00:00', '08:00'], n, now).map((s) => s.copy);
  assert.equal(night(6)[0], 'streak1-goal');
  assert.match(night(6).slice(1).join(), /^streak2-\d,streak3-\d,streak4-\d$/);
  assert.equal(streakSlots(['00:00', '08:00'], 6, now)[0].title, '오늘만 하면 7일 연속이에요');
  assert.ok(night(7).every((x) => !x.endsWith('goal')));
});

test('문구: 가장 많이 예약해도 iOS 한도(64개) 안', () => {
  const n = week({ settings: { ...base, daily_count: 5, quiet: ['00:00', '08:00'] }, streakAtRisk: true, streak: 5 }).length;
  assert.ok(n <= 40, String(n));
});
