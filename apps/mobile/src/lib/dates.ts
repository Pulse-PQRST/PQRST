// 날짜 — DB에 보내는 날짜, 화면에 보이는 날짜. 하루의 경계는 기기 시간대의 자정
//   React Native를 import하지 않음 (dates.test.ts가 node로 바로 읽음)
import { t } from '../i18n/index.ts';

/** 기기 기준 오늘 날짜 (streak는 사용자 날짜로 — quiz_sessions.local_date) */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 다음 날 0시까지 남은 시간 (밀리초, 기기 시간대) */
export function msToNextDay(now = new Date()): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

/** '12/27'. 올해가 아니면 '2026/12/27' — 해가 바뀌면 월·일만으로는 언제 것인지 알 수 없다 */
export function shortDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  return d.getFullYear() === now.getFullYear() ? day : `${d.getFullYear()}/${day}`;
}

/** '2026. 12. 27.' */
export function fullDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
}

/** 지난 시각 → '방금·5분 전·3일 전'. now는 화면에서 useNow()로 받는다 (안에서 읽으면 다시 그려도 바뀌지 않는다) */
export function relativeTime(iso: string, now: number): string {
  const m = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return t.time.justNow;
  if (m < 60) return t.time.minutesAgo(m);
  const h = Math.floor(m / 60);
  if (h < 24) return t.time.hoursAgo(h);
  return t.time.daysAgo(Math.floor(h / 24));
}

const SEOUL_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** 하루 AI 한도가 그 뒤로 다시 찼는지. 한도는 기기가 아니라 서울의 자정에 찬다 (서버 llm_reserve) */
export function limitReset(iso: string | null, now: number): boolean {
  const day = (ms: number) => Math.floor((ms + SEOUL_MS) / DAY_MS);
  return !!iso && day(now) > day(new Date(iso).getTime());
}

/** 다음 복습 날짜 → '오늘·내일·3일 후' */
export function dueLabel(iso: string | null, now = new Date()): string | null {
  if (!iso) return null;
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(new Date(iso)) - day(now)) / 86400000);
  if (diff <= 0) return t.time.today;
  if (diff === 1) return t.time.tomorrow;
  return t.time.daysLater(diff);
}

/** 오늘 한 채점 하나 */
export interface TodayLog {
  rating: number;
  judged_by: string;
  quiz_sessions: { mode: string } | null;
}

/**
 * 화면에 보일 다음 복습 시각. 오늘 푼 카드는 기한이 몇 분 뒤여도(학습 단계) 오늘 덱에 다시 나오지 않고 내일 나온다.
 * 하루 덱에서 '오늘 다시'만 누른 카드는 오늘 또 나온다 (서버 study_cards의 postponed와 같은 규칙)
 */
export function shownDue(due: string, todayLogs: TodayLog[], now = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const postponed =
    todayLogs.every((l) => l.judged_by === 'self' && l.rating === 1) && todayLogs.some((l) => l.quiz_sessions?.mode === 'today');
  return todayLogs.length && !postponed && new Date(due) < tomorrow ? tomorrow.toISOString() : due;
}
