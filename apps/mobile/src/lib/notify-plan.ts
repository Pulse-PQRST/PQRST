// F8 복습 알림 계획 (순수 함수 — 테스트: notify-plan.test.ts). 예약은 notifications.ts
//   plan.md §12-D: '최근 공부한 시간대(자동)' 1줄 + 직접 추가한 시간들(최대 5개), 밤 무음 기본 없음,
//   '알림 받지 않을 시간'은 따로 켜는 설정(그 사이 알림은 끝나는 시각으로 미루고, 재촉은 그날 건너뜀)
//   같은 날 여러 번 울리면 회차마다 다른 표현. 그날 퀴즈를 끝냈으면 그날 남은 알림은 없음
//   iOS 로컬 알림 대기 64개 한도: 7일 × 하루 최대 6개 + 재촉 2개 = 44개
export interface PlanSettings {
  enabled: boolean;
  auto_time: boolean;
  times: string[];
  nudge_time: string;
  quiet: [string, string] | null;
}

export interface PlannedNotification {
  kind: 'expression' | 'nudge';
  date: Date;
  title: string;
  body: string;
}

export const DAYS_AHEAD = 7;
export const DEFAULT_STUDY_TIME = '20:00';

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

function at(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(day);
  d.setHours(h, m || 0, 0, 0);
  return d;
}

/** 무음 구간 안인지 (자정을 넘는 구간 23:00–08:00도) */
export function inQuiet(hhmm: string, quiet: [string, string] | null): boolean {
  if (!quiet) return false;
  const t = toMin(hhmm);
  const [s, e] = quiet.map(toMin);
  if (s === e) return false;
  return s < e ? t >= s && t < e : t >= s || t < e;
}

/** 무음 구간에 걸리면 끝나는 시각으로 미룸 */
export function outOfQuiet(hhmm: string, quiet: [string, string] | null): string {
  return quiet && inQuiet(hhmm, quiet) ? quiet[1] : hhmm;
}

/** 최근 퀴즈 완료 시각들 → 중앙값, 30분 단위 */
export function typicalTime(completedAt: string[]): string | null {
  if (!completedAt.length) return null;
  const mins = completedAt
    .map((iso) => {
      const d = new Date(iso);
      return d.getHours() * 60 + d.getMinutes();
    })
    .sort((a, b) => a - b);
  const mid = mins[Math.floor(mins.length / 2)];
  const rounded = Math.round(mid / 30) * 30;
  const h = Math.floor(rounded / 60) % 24;
  return `${String(h).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`;
}

/** 그날 울릴 시간들 (자동 + 직접, 무음 반영, 겹치면 하나) */
export function dailyTimes(settings: PlanSettings, autoTime: string): string[] {
  const raw = [...(settings.auto_time ? [autoTime] : []), ...settings.times.slice(0, 5)];
  return [...new Set(raw.map((t) => outOfQuiet(t, settings.quiet)))].sort((a, b) => toMin(a) - toMin(b));
}

export function planNotifications(input: {
  now: Date;
  settings: PlanSettings;
  /** 자동 줄의 시간 (최근 공부한 시간대, 없으면 20:00) */
  autoTime: string;
  studiedToday: boolean;
  streak: number;
  expressions: string[];
}): PlannedNotification[] {
  const { now, settings } = input;
  if (!settings.enabled) return [];
  const times = dailyTimes(settings, input.autoTime);
  const nudge = settings.nudge_time || '21:00';
  const out: PlannedNotification[] = [];
  let n = 0;

  for (let i = 0; i < DAYS_AHEAD; i++) {
    const day = new Date(now);
    day.setDate(now.getDate() + i);
    const skipToday = i === 0 && input.studiedToday;
    for (const t of times) {
      const d = at(day, t);
      const expr = input.expressions.length ? input.expressions[n % input.expressions.length] : null;
      n++;
      if (d <= now || skipToday || !expr) continue;
      out.push({ kind: 'expression', date: d, title: `${expr}, 기억나시나요?`, body: '지금 복습하러 가기' });
    }
    if (i <= 1 && !skipToday && !inQuiet(nudge, settings.quiet)) {
      const d = at(day, nudge);
      if (d > now) {
        out.push({
          kind: 'nudge',
          date: d,
          title: input.streak > 0 ? `연속 ${input.streak}일째!` : '오늘의 복습',
          body: input.streak > 0 ? '오늘 안에 복습을 마무리해주세요' : '오늘 복습할 표현이 기다리고 있어요',
        });
      }
    }
  }
  return out;
}
