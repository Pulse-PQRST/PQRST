// F8 복습 알림 — expo-notifications 로컬 예약 (iOS 무료 계정은 원격 푸시 불가, plan.md §3.1)
//   8-1 표현형: 학습 시간에 "○○, 기억나시나요? 지금 복습하러 가기" (앞으로 7일, 날마다 다른 표현)
//   8-2 재촉형: 21시(nudge_time)에 "연속 N일째! 오늘 안에 복습을 마무리해주세요" (오늘·내일, 오늘 퀴즈를 끝냈으면 오늘 것은 없음)
//   학습 시간 = 설정값, 없으면 최근 퀴즈 완료 시각(중앙값, 30분 단위), 그것도 없으면 20:00
//   밤 23~8시는 고정 무음: 그 사이 시간은 22:30 / 08:00으로 옮긴다
//   앱이 열릴 때·앞으로 올 때·프로필(streak·마지막 학습일·설정)이 바뀔 때 전부 지우고 다시 예약한다.
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { logEvent } from './events';
import { type NotificationSettings, useProfile } from './profile';
import { localDate } from './quiz';
import { supabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const DEFAULT_STUDY_TIME = '20:00';
const DAYS_AHEAD = 7;

export interface PlannedNotification {
  kind: 'expression' | 'nudge';
  date: Date;
  title: string;
  body: string;
}

function at(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(day);
  d.setHours(h, m || 0, 0, 0);
  return d;
}

/** 무음 시간(23~8시)에 걸리면 옮긴다 */
export function outOfQuiet(hhmm: string, quiet: [string, string] = ['23:00', '08:00']): string {
  const [h, m] = hhmm.split(':').map(Number);
  const mins = h * 60 + (m || 0);
  const [qs, qe] = quiet.map((t) => {
    const [a, b] = t.split(':').map(Number);
    return a * 60 + (b || 0);
  });
  if (mins >= qs) return '22:30';
  if (mins < qe) return quiet[1];
  return hhmm;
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

export function planNotifications(input: {
  now: Date;
  settings: NotificationSettings;
  studyTime: string;
  studiedToday: boolean;
  streak: number;
  expressions: string[];
}): PlannedNotification[] {
  const { now, settings } = input;
  if (!settings.enabled) return [];
  const quiet = settings.quiet ?? ['23:00', '08:00'];
  const study = outOfQuiet(input.studyTime, quiet);
  const nudge = outOfQuiet(settings.nudge_time || '21:00', quiet);
  const out: PlannedNotification[] = [];

  for (let i = 0; i < DAYS_AHEAD; i++) {
    const day = new Date(now);
    day.setDate(now.getDate() + i);
    const expr = input.expressions[i % Math.max(1, input.expressions.length)];
    const s = at(day, study);
    // 오늘 이미 공부했으면 오늘 표현형은 생략
    if (s > now && !(i === 0 && input.studiedToday) && expr) {
      out.push({ kind: 'expression', date: s, title: `${expr}, 기억나시나요?`, body: '지금 복습하러 가기' });
    }
    if (i <= 1) {
      const n = at(day, nudge);
      if (n > now && !(i === 0 && input.studiedToday)) {
        out.push({
          kind: 'nudge',
          date: n,
          title: input.streak > 0 ? `연속 ${input.streak}일째!` : '오늘의 복습',
          body: input.streak > 0 ? '오늘 안에 복습을 마무리해주세요' : '오늘 복습할 표현이 기다리고 있어요',
        });
      }
    }
  }
  return out;
}

async function upcomingExpressions(): Promise<string[]> {
  const { data } = await supabase
    .from('cards')
    .select('due, senses!inner(deleted_at, expressions!inner(text, base_form, deleted_at))')
    .order('due')
    .limit(DAYS_AHEAD * 2);
  const rows = (data ?? []) as unknown as {
    senses: {
      deleted_at: string | null;
      expressions: { text: string; base_form: string | null; deleted_at: string | null };
    };
  }[];
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.senses?.deleted_at || r.senses?.expressions?.deleted_at) continue;
    const e = r.senses.expressions.base_form ?? r.senses.expressions.text;
    if (e) seen.add(e);
  }
  return [...seen];
}

async function recentStudyTime(): Promise<string | null> {
  const { data } = await supabase
    .from('quiz_sessions')
    .select('completed_at')
    .not('completed_at', 'is', null)
    .order('completed_at', { ascending: false })
    .limit(7);
  return typicalTime((data ?? []).map((r) => r.completed_at as string));
}

export async function reschedule(p: {
  settings: NotificationSettings;
  streak: number;
  lastStudyDate: string | null;
}): Promise<number> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted || !p.settings.enabled) return 0;

  const studyTime = p.settings.study_time ?? (await recentStudyTime()) ?? DEFAULT_STUDY_TIME;
  const plan = planNotifications({
    now: new Date(),
    settings: p.settings,
    studyTime,
    studiedToday: p.lastStudyDate === localDate(),
    streak: p.streak,
    expressions: await upcomingExpressions(),
  });
  for (const n of plan) {
    await Notifications.scheduleNotificationAsync({
      content: { title: n.title, body: n.body, data: { url: '/quiz', kind: n.kind } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.date },
    });
  }
  return plan.length;
}

/** 온보딩 0-4에서 */
export async function requestPermission(): Promise<boolean> {
  const r = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return r.granted;
}

/** 온보딩 뒤 루트에서 한 번 — 프로필이 바뀌거나 앱이 앞으로 오면 다시 예약 */
export function useNotificationSync() {
  const { profile } = useProfile();
  // 프로필을 다시 불러와도 값이 같으면 다시 예약하지 않게 문자열 키로
  const key = JSON.stringify({
    settings: profile.notification_settings,
    streak: profile.streak_days,
    lastStudyDate: profile.last_study_date,
  });

  useEffect(() => {
    const p = JSON.parse(key) as { settings: NotificationSettings; streak: number; lastStudyDate: string | null };
    const run = () => {
      reschedule(p)
        .then((n) => {
          if (n) logEvent('notification_scheduled', { count: n });
        })
        .catch((e) => console.warn('notifications', e));
    };
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [key]);
}
