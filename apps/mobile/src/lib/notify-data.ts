// 복습 알림 계획에 넣을 값을 서버에서 모은다. 기기 예약(notifications.ts)과 임시 웹앱의 웹푸시(notifications.web.ts)가 같이 쓴다
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { localDate } from './dates';
import { logEvent } from './events';
import { DAYS_AHEAD, type PlannedNotification, planNotifications } from './notify-plan';
import { type NotificationSettings, useProfile } from './profile';
import { fetchTodayStatus } from './quiz';
import { studiedOn } from './streak';
import { supabase } from './supabase';

export interface NotifyProfile {
  settings: NotificationSettings;
  streak: number;
  lastStudyDate: string | null;
  targetLang: string | null;
}

const STUDY_LOOKBACK_DAYS = 14;

/** 지금 언어의 기한이 가까운 표현들과 가장 이른 기한 */
async function upcoming(lang: string): Promise<{ expressions: string[]; nextDue: Date | null }> {
  const { data, error } = await supabase
    .from('cards')
    .select('due, senses!inner(deleted_at, expressions!inner(text, base_form, deleted_at, lang))')
    .is('senses.deleted_at', null)
    .is('senses.expressions.deleted_at', null)
    .eq('senses.expressions.lang', lang)
    .order('due')
    .limit(DAYS_AHEAD * 6);
  if (error) throw error;
  const rows = (data ?? []) as unknown as {
    due: string;
    senses: { expressions: { text: string; base_form: string | null } };
  }[];
  const seen = new Set<string>();
  for (const r of rows) {
    const e = r.senses.expressions.base_form ?? r.senses.expressions.text;
    if (e) seen.add(e);
  }
  return { expressions: [...seen], nextDue: rows.length ? new Date(rows[0].due) : null };
}

/** 최근 14일, 날마다 첫 퀴즈 시작 시각 (분, 기기 시계) — 기준 알림 계산용 */
async function recentStudyStarts(): Promise<number[]> {
  const since = new Date(Date.now() - STUDY_LOOKBACK_DAYS * 86400000).toISOString();
  const { data, error } = await supabase
    .from('quiz_sessions')
    .select('started_at')
    .gte('started_at', since)
    .order('started_at')
    .limit(500);
  if (error) throw error;
  const first = new Map<string, number>();
  for (const r of data ?? []) {
    const d = new Date(r.started_at as string);
    const key = localDate(d);
    if (!first.has(key)) first.set(key, d.getHours() * 60 + d.getMinutes());
  }
  return [...first.values()];
}

function yesterday(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDate(d);
}

export async function makePlan(p: NotifyProfile): Promise<PlannedNotification[]> {
  const [dailyStarts, status, { expressions, nextDue }] = await Promise.all([
    recentStudyStarts(),
    p.targetLang ? fetchTodayStatus(50) : null,
    p.targetLang ? upcoming(p.targetLang) : { expressions: [], nextDue: null },
  ]);
  // 프로필은 조금 옛것일 수 있다 (마지막 문제를 풀고 바로 앱을 내림) → 서버의 달성 여부도 본다
  const studiedToday = studiedOn(p.lastStudyDate, localDate()) || status?.goal_met === true;
  return planNotifications({
    now: new Date(),
    settings: p.settings,
    dailyStarts,
    studiedToday,
    streakAtRisk: p.lastStudyDate === yesterday(),
    streak: p.streak,
    dueCount: status?.overdue ?? 0,
    nextDue,
    expressions,
  });
}

let resync: (() => void) | null = null;
/** 표현이 새로 생기거나 지워지면 부른다. 하나도 없던 사람은 앱을 열 때 예약한 알림이 없고, 지운 표현은 알림 글에 남아 있다 */
export const resyncNotifications = () => resync?.();

/** 프로필이 바뀌거나 앱이 앞으로 오면 다시 예약. reschedule은 모듈에 둔 함수여야 한다 (예약한 수를 돌려준다) */
export function useRescheduling(reschedule: (p: NotifyProfile) => Promise<number>) {
  const { profile } = useProfile();
  // 프로필을 다시 불러와도 값이 같으면 다시 예약하지 않게 문자열 키로
  const key = JSON.stringify({
    settings: profile.notification_settings,
    streak: profile.streak_days,
    lastStudyDate: profile.last_study_date,
    targetLang: profile.target_lang,
  });

  useEffect(() => {
    const p = JSON.parse(key) as NotifyProfile;
    const run = () => {
      reschedule(p)
        .then((n) => {
          if (n) logEvent('notification_scheduled', { count: n });
        })
        .catch((e) => console.warn('notifications', e));
    };
    run();
    resync = run;
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => {
      sub.remove();
      if (resync === run) resync = null;
    };
  }, [key, reschedule]);
}
