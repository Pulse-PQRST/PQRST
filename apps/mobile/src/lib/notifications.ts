// F8 복습 알림 — expo-notifications 로컬 예약 (iOS 무료 계정은 원격 푸시 불가, plan.md §3.1)
//   8-1 표현형: 알림 시간마다 "○○, 기억나시나요? 지금 복습하러 가기" (앞으로 7일, 회차마다 다른 표현)
//   8-2 재촉형: 21시(nudge_time)에 "연속 N일째! 오늘 안에 복습을 마무리해주세요" (오늘·내일, 오늘 퀴즈를 끝냈으면 오늘 것은 없음)
//   알림 시간 = '최근 공부한 시간대(자동)'(최근 퀴즈 완료 중앙값, 30분 단위, 없으면 20:00) + 직접 추가한 시간들 (§12-D)
//   '알림 받지 않을 시간'은 기본 없음. 계획은 notify-plan.ts(순수 함수)
//   앱이 열릴 때·앞으로 올 때·프로필(streak·마지막 학습일·설정)이 바뀔 때 전부 지우고 다시 예약한다.
//   시간은 "20:30" 같은 벽시계 시간이라 나라를 옮겨도 다음에 앱을 열 때 그 나라 시계로 다시 예약됨 (위치 권한 불필요)
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { logEvent } from './events';
import { DAYS_AHEAD, DEFAULT_STUDY_TIME, planNotifications, typicalTime } from './notify-plan';
import { type NotificationSettings, useProfile } from './profile';
import { localDate } from './quiz';
import { supabase } from './supabase';

export { typicalTime } from './notify-plan';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

async function upcomingExpressions(): Promise<string[]> {
  const { data } = await supabase
    .from('cards')
    .select('due, senses!inner(deleted_at, expressions!inner(text, base_form, deleted_at))')
    .order('due')
    .limit(DAYS_AHEAD * 6);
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

/** 설정 '알림 시간' 시트의 '보통 20:30쯤' — 최근 퀴즈 완료 7번 중앙값 */
export async function recentStudyTime(): Promise<string | null> {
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
  if (!p.settings.enabled) return 0;
  // 권한은 온보딩 0-4에서만 물었다 → 이미 온보딩한 계정으로 새 기기·재설치에 들어오면 한 번도 안 물어서
  // 설정엔 '켜짐'인데 예약이 0개였음 (12/15 실기기). 이 기기에서 아직 안 물었으면 여기서 묻는다
  let perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.status === 'undetermined') {
    await requestPermission();
    perm = await Notifications.getPermissionsAsync();
  }
  if (!perm.granted) return 0;

  const autoTime = p.settings.auto_time ? ((await recentStudyTime()) ?? DEFAULT_STUDY_TIME) : DEFAULT_STUDY_TIME;
  const plan = planNotifications({
    now: new Date(),
    settings: p.settings,
    autoTime,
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
