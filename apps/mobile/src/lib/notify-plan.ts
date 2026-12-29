// F8 복습 알림 계획 (순수 함수 — 테스트: notify-plan.test.ts). 예약은 notifications.ts
//   숫자는 출발점이다. 실제 사용 데이터를 보고 조정한다
//
//   9. 일반 알림 — 사용자는 '하루 알림 횟수'(2~5, 기본 3, 상한)와 '방해 금지 시간'(기본 23:00~08:00)만 정한다
//     알림 가능 구간 = 방해 금지가 끝난 시각 ~ 21:00 (방해 금지가 그 전에 시작하면 그 시각까지)
//     1) 기준 알림 = 최근 14일 학습 시작 시각(날마다 첫 세션)의 중앙값, 기록이 3일 미만이면 19:30
//        구간 끝 이후면 구간 끝 1시간 전(21:00 → 20:00), 구간 시작 전이면 구간 시작
//     2) 나머지는 기준을 경계로 앞·뒤 구간에 길이 비례로 — 긴 쪽이 올림으로 먼저 가져감 — 각 쪽 안은 같은 간격(L/(k+1))
//        알림 사이는 2시간 이상 (모자라면 그 알림은 뺌 → 횟수는 상한)
//     3) 그날 학습(오늘 목표 달성)했으면 남은 알림은 없음. 다만 복습할 카드가 30장 이상 밀려 있으면 한 번만
//     4) 풀 카드가 없는 날에는 복습 알림 대신 연속학습 알림을 기준 시각에 한 번 보낸다 (추가 학습 한 문제로 이어지는 날)
//        Streak 알림을 껐거나, 저장한 카드가 없거나, 오늘 이미 학습했으면 보내지 않는다. 밤의 Streak 지키기(10)는 그대로
//   10. Streak 지키기 — 일반 알림과 따로, 하루 최대 4회(21:00 · 22:00 · 23:00 · 23:50), Streak 3일 이상일 때만
//     방해 금지가 항상 우선: 걸리는 시각은 뺀다. 방해 금지가 시작하는 바로 그 시각이면 5분 당긴다 (기본 23:00 → 22:55)
//     앞의 셋이 다 걸리면 방해 금지 시작 30분 전에 한 번 보낸다. 23:50은 당기지 않고, 방해 금지가 아닐 때만 보낸다
//     이 알림과 1시간 안에 겹치는 다른 알림은 뺀다 (방해 금지가 이르면 기준 알림 19:00, 지키기 19:30처럼 연달아 울린다)
//   11. 문구는 상황마다 여러 개를 돌려 쓴다 (i18n notify). 날짜로 순서를 정해서 앱을 열어 다시 예약해도 처음 문구로 돌아가지 않는다
//     복습 알림 네 번 중 한 번은 시간대에 맞춘 문구
//     앱을 안 연 지 2일·4일째에는 기준 시각의 복습 알림을 그날 문구로 바꾸고, 7일째에 마지막으로 한 번 보낸 뒤 멈춘다
//   같은 날 여러 번 울리면 회차마다 다른 표현. iOS 로컬 알림 대기 64개 한도: 7일 × 5 + 마지막 1 + Streak 4 = 40개

import { t } from '../i18n/index.ts';
import { shorten } from './fit-text.ts';

export interface PlanSettings {
  enabled: boolean;
  /** 하루 최대 일반 알림 수 2~5 */
  daily_count: number;
  /** 방해 금지 [시작, 끝] */
  quiet: [string, string];
  streak_nudge: boolean;
}

export interface PlannedNotification {
  kind: 'expression' | 'streak';
  date: Date;
  title: string;
  body: string;
  /** 어떤 문구인지 (review3, away4-1 …). 누르면 app_opened에 남긴다 */
  copy: string;
}

export const DAYS_AHEAD = 7;
export const DEFAULT_BASE_TIME = '19:30';
export const WINDOW_END = '21:00';
export const MIN_GAP_MIN = 120;
/** 밤의 Streak 지키기 앞뒤로 다른 알림을 비우는 시간 */
export const STREAK_GAP_MIN = 60;
export const MIN_STUDY_DAYS = 3;
export const BACKLOG_CARDS = 30;
export const STREAK_MIN_DAYS = 3;
export const DAILY_MIN = 2;
export const DAILY_MAX = 5;
/** 새 사용자의 기본 횟수. DB 기본값(profiles.notification_settings)과 같게 */
export const DAILY_DEFAULT = 3;
export const DEFAULT_QUIET: [string, string] = ['23:00', '08:00'];

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

export const toHHMM = (min: number) => {
  const t = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const round5 = (min: number) => Math.round(min / 5) * 5;

function at(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(day);
  d.setHours(h, m || 0, 0, 0);
  return d;
}

/** 방해 금지 안인지 (자정을 넘는 구간 23:00–08:00도) */
export function inQuiet(hhmm: string, quiet: [string, string] | null): boolean {
  if (!quiet) return false;
  const t = toMin(hhmm);
  const [s, e] = quiet.map(toMin);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}

/** 알림 가능 구간 (분) — 방해 금지 끝 ~ 21:00, 방해 금지가 그 사이에 시작하면 그 시각까지 */
export function notifyWindow(quiet: [string, string]): { start: number; end: number } {
  // 시작과 끝이 같으면 막는 시간이 없다(inQuiet). 그래도 밤에는 보내지 않게 기본 구간을 쓴다
  if (toMin(quiet[0]) === toMin(quiet[1])) return notifyWindow(DEFAULT_QUIET);
  const start = toMin(quiet[1]);
  let end = toMin(WINDOW_END);
  const qs = toMin(quiet[0]);
  if (qs > start && qs < end) end = qs;
  // 방해 금지가 21시 가까이 또는 넘어서 끝나면 최소 1시간은 남김. 다음 방해 금지가 그 전에 시작하면 거기까지만
  if (end - start < 60) end = Math.min(start + 60, qs > start ? qs : 1439);
  return { start, end };
}

/** 학습 시작 시각들(분, 날마다 첫 세션) → 기준 알림 시각. 3일 미만이면 19:30, 구간 안으로 맞춤 */
export function baseTime(dailyStarts: number[], win: { start: number; end: number }): number {
  let base: number;
  if (dailyStarts.length < MIN_STUDY_DAYS) base = toMin(DEFAULT_BASE_TIME);
  else {
    const s = [...dailyStarts].sort((a, b) => a - b);
    const mid = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
    base = round5(mid);
  }
  if (base >= win.end) base = Math.max(win.start, win.end - 60);
  if (base < win.start) base = win.start;
  return base;
}

/** 그날 일반 알림 시각들 (분, 오름차순) */
export function dailySlots(count: number, base: number, win: { start: number; end: number }): number[] {
  const n = Math.min(DAILY_MAX, Math.max(1, Math.round(count)));
  const k = n - 1;
  const front = Math.max(0, base - win.start);
  const back = Math.max(0, win.end - base);
  const total = front + back;
  let kFront = 0;
  let kBack = 0;
  if (k > 0 && total > 0) {
    if (front >= back) {
      kFront = Math.min(k, Math.ceil((k * front) / total));
      kBack = k - kFront;
    } else {
      kBack = Math.min(k, Math.ceil((k * back) / total));
      kFront = k - kBack;
    }
  }
  const spread = (from: number, len: number, m: number) =>
    Array.from({ length: m }, (_, i) => round5(from + (len * (i + 1)) / (m + 1)));
  const others = [...spread(win.start, front, kFront), ...spread(base, back, kBack)];
  // 2시간 간격: 기준을 먼저 두고, 나머지는 기준에 가까운 것부터 넣을 수 있으면 넣음
  const kept = [base];
  for (const t of others.sort((a, b) => Math.abs(a - base) - Math.abs(b - base))) {
    if (kept.every((x) => Math.abs(x - t) >= MIN_GAP_MIN)) kept.push(t);
  }
  return kept.sort((a, b) => a - b);
}

/** 달력 날짜의 번호. 하루에 1씩 는다 (서머타임이 있어도) */
const dayNumber = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

type Copy = Pick<PlannedNotification, 'title' | 'body' | 'copy'>;
type Text<A> = { title: (a: A) => string; body: (a: A) => string };

/** 목록에서 i번째(넘으면 처음부터) 문구 */
function pick<A>(name: string, list: Text<A>[], i: number, arg: A): Copy {
  const at = i % list.length;
  return { title: list[at].title(arg), body: list[at].body(arg), copy: `${name}-${at}` };
}

const timeBand = (hour: number) => (hour < 11 ? 'morning' : hour < 14 ? 'noon' : hour < 18 ? 'afternoon' : 'evening');

/** 복습 알림 문구. i는 날짜와 회차로 정한 번호라 이어지는 알림끼리 문구가 겹치지 않는다 */
function reviewCopy(i: number, date: Date, expr: string): Copy {
  const round = Math.floor(i / 4);
  if (i % 4 < 3) return pick('review', t.notify.review, round * 3 + (i % 4), expr);
  const band = timeBand(date.getHours());
  return pick(band, t.notify.byTime[band], round, expr);
}

/** 연속을 하루 더 하면 이 수가 되는 날은 제목으로 알린다 */
const MILESTONES = [7, 14, 30, 50, 100, 200, 365];

type StreakSlot = 'streak1' | 'streak2' | 'streak3' | 'streak4';

/** 이어 온 연속(n일)이 있을 때의 문구 */
function streakCopy(name: 'rest' | StreakSlot, day: Date, n: number): Copy {
  const c = pick(name, t.notify[name], dayNumber(day), n);
  // 22시부터는 재촉하는 문구가 먼저다 (같은 제목이 하룻밤에 두 번 나오지도 않는다)
  if ((name !== 'rest' && name !== 'streak1') || !MILESTONES.includes(n + 1)) return c;
  return { title: t.notify.milestoneTitle(n + 1), body: t.notify[name][0].body(n), copy: `${name}-goal` };
}

const STREAK_SLOTS: { time: string; copy: StreakSlot }[] = [
  { time: '21:00', copy: 'streak1' },
  { time: '22:00', copy: 'streak2' },
  { time: '23:00', copy: 'streak3' },
];
const LAST_CALL: (typeof STREAK_SLOTS)[number] = { time: '23:50', copy: 'streak4' };

/** 방해 금지가 시작하는 시각과 겹친 알림을 당기는 시간 (분) */
const QUIET_LEAD_MIN = 5;

/** Streak 알림 시각·문구 (맨 위 10) */
export function streakSlots(quiet: [string, string], streak: number, day: Date): (Copy & { time: string })[] {
  const before = (min: number) => toHHMM(toMin(quiet[0]) - min);
  const slots = STREAK_SLOTS.map((s) => ({
    ...s,
    time: s.time === quiet[0] && inQuiet(s.time, quiet) ? before(QUIET_LEAD_MIN) : s.time,
  })).filter((s) => !inQuiet(s.time, quiet));
  if (!slots.length && !inQuiet(before(30), quiet)) slots.push({ time: before(30), copy: 'streak2' });
  if (!inQuiet(LAST_CALL.time, quiet)) slots.push(LAST_CALL);
  return slots.map((s) => ({ time: s.time, ...streakCopy(s.copy, day, streak) }));
}

interface PlanInput {
  now: Date;
  settings: PlanSettings;
  /** 최근 14일 날마다 첫 학습 시작 시각 (분) */
  dailyStarts: number[];
  /** 오늘 목표를 채웠는지 (last_study_date = 오늘) */
  studiedToday: boolean;
  /** 어제까지 이어 온 Streak이 오늘 끊길 수 있는지 (last_study_date = 어제) */
  streakAtRisk: boolean;
  streak: number;
  /** 오늘 풀 카드 수 (오늘 끝낸 카드는 뺀 것) */
  dueCount: number;
  /** 가장 이른 기한. 그날까지 기한이 되는 카드가 없으면 그날은 연속학습 알림으로 바꾼다 */
  nextDue: Date | null;
  expressions: string[];
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** 오늘에서 i일 뒤에 풀 카드가 있는지. 오늘은 센 수로, 뒤의 날은 가장 이른 기한으로 */
function hasCards(input: PlanInput, i: number): boolean {
  if (i === 0) return input.dueCount > 0;
  return !!input.nextDue && input.nextDue < addDays(input.now, i + 1);
}

/** 풀 카드가 없는 날의 연속학습 알림 (맨 위 9-4) */
function restNotification(input: PlanInput, i: number, date: Date): PlannedNotification | null {
  if (!input.settings.streak_nudge || !input.nextDue || (i === 0 && input.studiedToday) || date <= input.now) return null;
  // 그날까지 확실히 이어져 있는 연속만 숫자로 말한다
  const alive = input.streak > 0 && (i === 0 ? input.streakAtRisk : i === 1 && input.studiedToday);
  return {
    kind: 'streak',
    date,
    ...(alive ? streakCopy('rest', date, input.streak) : pick('restStart', t.notify.restStart, dayNumber(date), 0)),
  };
}

/** 밤의 Streak 지키기 (맨 위 10). 오늘 했으면 내일, 아직이면 오늘. 그 뒤는 앱을 열 때 다시 계산한다 */
function streakNotifications(input: PlanInput, quiet: [string, string]): PlannedNotification[] {
  if (!input.settings.streak_nudge || input.streak < STREAK_MIN_DAYS) return [];
  if (!input.studiedToday && !input.streakAtRisk) return [];
  const day = addDays(input.now, input.studiedToday ? 1 : 0);
  return streakSlots(quiet, input.streak, day)
    .map(({ time, ...copy }): PlannedNotification => ({ kind: 'streak', date: at(day, time), ...copy }))
    .filter((n) => n.date > input.now);
}

export function planNotifications(input: PlanInput): PlannedNotification[] {
  const { now, settings, expressions } = input;
  if (!settings.enabled) return [];
  const quiet = settings.quiet ?? DEFAULT_QUIET;
  const win = notifyWindow(quiet);
  const base = baseTime(input.dailyStarts, win);
  const slots = dailySlots(settings.daily_count, base, win).map(toHHMM);
  const night = streakNotifications(input, quiet);
  const out = [...night];
  /** 밤의 Streak 지키기와 너무 가까운 시각 */
  const crowded = (d: Date) => night.some((x) => Math.abs(x.date.getTime() - d.getTime()) < STREAK_GAP_MIN * 60000);
  /** 표현 알림마다 다른 표현 */
  let n = 0;

  for (let i = 0; i < DAYS_AHEAD; i++) {
    const day = addDays(now, i);
    if (!hasCards(input, i)) {
      const rest = restNotification(input, i, at(day, toHHMM(base)));
      if (rest && !crowded(rest.date)) out.push(rest);
      continue;
    }
    if (!expressions.length) continue;
    let times = slots.map((x) => at(day, x)).filter((d) => d > now && !crowded(d));
    // 오늘 목표를 채웠으면 그만. 많이 밀렸을 때만 한 번
    if (i === 0 && input.studiedToday) times = input.dueCount >= BACKLOG_CARDS ? times.slice(0, 1) : [];
    for (const date of times) {
      const expr = shorten(expressions[n++ % expressions.length]);
      const hhmm = toHHMM(date.getHours() * 60 + date.getMinutes());
      const copy =
        hhmm === toHHMM(base) && t.notify.away[i]
          ? pick(`away${i}`, t.notify.away[i], dayNumber(day), expr)
          : reviewCopy(dayNumber(day) * slots.length + slots.indexOf(hhmm), date, expr);
      out.push({ kind: 'expression', date, ...copy });
    }
  }
  // 저장한 표현이 있으면 마지막 인사
  if (expressions.length) {
    const date = at(addDays(now, DAYS_AHEAD), toHHMM(base));
    out.push({ kind: 'expression', date, ...pick(`away${DAYS_AHEAD}`, t.notify.away[DAYS_AHEAD], 0, '') });
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}
