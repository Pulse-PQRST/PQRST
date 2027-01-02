// F8 복습 알림 — expo-notifications 로컬 예약 (iOS 무료 계정은 원격 푸시 불가)
//   사용자는 하루 알림 횟수(2~5), 방해 금지 시간, Streak 지키기 알림만 정하고
//   시각은 최근 14일 학습 시작 시각으로 앱이 계산한다 (notify-plan.ts, 순수 함수)
//   8-1 일반: "○○, 기억나시나요?" 등 (앞으로 7일, 회차마다 다른 표현과 문구. 7일째에 마지막 인사)
//   Streak: 21:00 · 22:00 · 23:00(기본 방해 금지면 22:55) · 23:50(방해 금지가 아닐 때만) (Streak 3일 이상, 오늘 목표를 아직 못 채웠을 때)
//   앱이 열릴 때·앞으로 올 때·표현을 저장하거나 지울 때·프로필(streak·마지막 학습일·설정)이 바뀔 때 전부 지우고 다시 예약한다.
//   → 오늘 목표를 채우면(퀴즈 완료 → 프로필 새로고침) 남은 오늘 알림은 바로 사라짐
//   시간은 벽시계 시간이라 나라를 옮겨도 다음에 앱을 열 때 그 나라 시계로 다시 예약됨 (위치 권한 불필요)
import * as Notifications from 'expo-notifications';

import { makePlan, type NotifyProfile, useRescheduling } from './notify-data';

export { resyncNotifications } from './notify-data';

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

// 다시 예약이 겹치지 않게 (권한 창이 떴다 닫히며 앱이 다시 active가 되거나, 설정을 연달아 바꿀 때)
//   새 예약이 시작되면 앞선 예약은 다음 await 뒤에 멈춘다
//   필요한 값을 다 불러온 뒤에만 옛 예약을 지운다. 연결이 안 돼 불러오지 못하면(throw) 옛 예약이 그대로 남는다
let generation = 0;

async function reschedule(p: NotifyProfile): Promise<number> {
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

  const plan = await makePlan(p);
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

/** 로그아웃하기 전에. 기기에 예약한 것은 clearNotifications가 지워서 할 일이 없다 (웹은 서버에서 이 기기를 지운다) */
export async function forgetDevice(): Promise<void> {}

/** 이 기기에서 알림을 쓸 수 있는지. 웹에서만 아닐 수 있다 */
export const NOTIFY_SUPPORTED = true;

/** 기기의 알림 허용 상태. canAsk면 허용 창을 띄울 수 있다 */
export async function notifyPermission(): Promise<{ granted: boolean; canAsk: boolean; undetermined: boolean }> {
  const p = await Notifications.getPermissionsAsync();
  return { granted: p.granted, canAsk: p.canAskAgain, undetermined: p.status === 'undetermined' };
}

/** 온보딩 뒤 루트에서 한 번 */
export const useNotificationSync = () => useRescheduling(reschedule);
