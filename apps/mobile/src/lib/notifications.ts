// F8 복습 알림 — expo-notifications 로컬 예약 (iOS 무료 계정은 원격 푸시 불가)
//   사용자는 하루 알림 횟수(2~5), 방해 금지 시간, Streak 지키기 알림만 정하고
//   시각은 최근 14일 학습 시작 시각으로 앱이 계산한다 (notify-plan.ts, 순수 함수)
//   8-1 일반: "○○, 기억나시나요?" 등 (앞으로 7일, 회차마다 다른 표현과 문구. 7일째에 마지막 인사)
//   Streak: 21:00 · 22:00 · 23:00(기본 방해 금지면 22:55) · 23:50(방해 금지가 아닐 때만) (Streak 3일 이상, 오늘 목표를 아직 못 채웠을 때)
//   앱이 열릴 때·앞으로 올 때·표현을 저장하거나 지울 때·프로필(streak·마지막 학습일·설정)이 바뀔 때 전부 지우고 다시 예약한다.
//   → 오늘 목표를 채우면(퀴즈 완료 → 프로필 새로고침) 남은 오늘 알림은 바로 사라짐
//   시간은 벽시계 시간이라 나라를 옮겨도 다음에 앱을 열 때 그 나라 시계로 다시 예약됨 (위치 권한 불필요)
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { logEvent } from './events';
import { DAYS_AHEAD, planNotifications } from './notify-plan';
import { type NotificationSettings, useProfile } from './profile';
import { fetchTodayStatus } from './quiz';
import { localDate } from './dates';
import { studiedOn } from './streak';
import { supabase } from './supabase';

/** 퀴즈를 푸는 중인지 (use-quiz-set). 그때는 "지금 복습하기" 배너를 띄우지 않고 알림 센터에만 둔다 */
let solving = false;
export function setSolving(on: boolean) {
  solving = on;
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: !solving,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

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
export async function recentStudyStarts(): Promise<number[]> {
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

// 다시 예약이 겹치지 않게 (권한 창이 떴다 닫히며 앱이 다시 active가 되거나, 설정을 연달아 바꿀 때)
//   새 예약이 시작되면 앞선 예약은 다음 await 뒤에 멈춘다
//   필요한 값을 다 불러온 뒤에만 옛 예약을 지운다. 연결이 안 돼 불러오지 못하면(throw) 옛 예약이 그대로 남는다
let generation = 0;

function yesterday(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDate(d);
}

export async function reschedule(p: {
  settings: NotificationSettings;
  streak: number;
  lastStudyDate: string | null;
  targetLang: string | null;
}): Promise<number> {
  const mine = ++generation;
  const stale = () => mine !== generation;
  if (!p.settings.enabled) {
    await Notifications.cancelAllScheduledNotificationsAsync();
    return 0;
  }
  // 권한은 온보딩에서 묻는데, 온보딩한 계정으로 새 기기·재설치에 들어오면 안 물은 상태 → 여기서 묻는다
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.status === 'undetermined') {
    await requestPermission();
    perm = await Notifications.getPermissionsAsync();
  }
  if (!perm.granted || stale()) return 0;

  const [dailyStarts, status, { expressions, nextDue }] = await Promise.all([
    recentStudyStarts(),
    p.targetLang ? fetchTodayStatus(50) : null,
    p.targetLang ? upcoming(p.targetLang) : { expressions: [], nextDue: null },
  ]);
  // 프로필은 조금 옛것일 수 있다 (마지막 문제를 풀고 바로 앱을 내림) → 서버의 달성 여부도 본다
  const studiedToday = studiedOn(p.lastStudyDate, localDate()) || status?.goal_met === true;
  const plan = planNotifications({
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
  if (stale()) return 0;
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const n of plan) {
    if (stale()) return 0;
    await Notifications.scheduleNotificationAsync({
      content: { title: n.title, body: n.body, data: { url: '/quiz', kind: n.kind, copy: n.copy } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.date },
    });
  }
  return plan.length;
}

/** 예약한 알림과 이미 온 알림을 모두 지우고, 진행 중인 예약도 멈춘다 (로그아웃·계정 삭제) */
export async function clearNotifications(): Promise<void> {
  generation++;
  await Notifications.cancelAllScheduledNotificationsAsync();
  await Notifications.dismissAllNotificationsAsync();
  // 로그아웃한 채 누른 알림이 다음 계정에서 퀴즈를 열지 않게
  await Notifications.clearLastNotificationResponseAsync();
}

/** 온보딩 알림 단계·설정에서 */
export async function requestPermission(): Promise<boolean> {
  const r = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return r.granted;
}

let resync: (() => void) | null = null;
/** 표현이 새로 생기거나 지워지면 부른다. 하나도 없던 사람은 앱을 열 때 예약한 알림이 없고, 지운 표현은 알림 글에 남아 있다 */
export const resyncNotifications = () => resync?.();

/** 온보딩 뒤 루트에서 한 번 — 프로필이 바뀌거나 앱이 앞으로 오면 다시 예약 */
export function useNotificationSync() {
  const { profile } = useProfile();
  // 프로필을 다시 불러와도 값이 같으면 다시 예약하지 않게 문자열 키로
  const key = JSON.stringify({
    settings: profile.notification_settings,
    streak: profile.streak_days,
    lastStudyDate: profile.last_study_date,
    targetLang: profile.target_lang,
  });

  useEffect(() => {
    const p = JSON.parse(key) as {
      settings: NotificationSettings;
      streak: number;
      lastStudyDate: string | null;
      targetLang: string | null;
    };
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
  }, [key]);
}
