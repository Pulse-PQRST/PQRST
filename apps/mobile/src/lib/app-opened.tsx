// H1 `app_opened{from: notification · share · direct}` + 알림을 누르면 퀴즈로
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { logEvent } from './events';

type From = 'notification' | 'share' | 'direct';

/** 이미 처리한 알림. 앱을 켠 알림은 리스너와 getLastNotificationResponse 양쪽으로 올 수 있다 */
let handled: string | null = null;

/** 처음 보는 알림이면 true. 네이티브에 남은 기록도 지워 다음에 앱을 열 때 또 퀴즈로 가지 않게 한다 */
function claim(r: Notifications.NotificationResponse): boolean {
  const key = `${r.notification.request.identifier}:${r.notification.date}`;
  Notifications.clearLastNotificationResponseAsync().catch(() => {});
  if (key === handled) return false;
  handled = key;
  return true;
}

function lastResponse(): Notifications.NotificationResponse | null {
  try {
    return Notifications.getLastNotificationResponse();
  } catch {
    return null; // 지원하지 않는 플랫폼
  }
}

let openQuizzes = 0;
/** 퀴즈 화면이 떠 있는 동안. 그때 알림을 누르면 하던 퀴즈로 돌아가기만 한다 (또 열면 같은 문제를 두 번 푼다) */
export function useQuizOpen() {
  useEffect(() => {
    openQuizzes += 1;
    return () => {
      openQuizzes -= 1;
    };
  }, []);
}

function openUrlFrom(response: Notifications.NotificationResponse | null) {
  const url = response?.notification.request.content.data?.url;
  if (typeof url !== 'string' || !url.startsWith('/')) return;
  if (!(url.startsWith('/quiz') && openQuizzes)) router.push(url as '/quiz');
}

export function AppOpenedTracker() {
  useEffect(() => {
    let pending: From | null = null;
    // 리스너보다 먼저 확인한다. 앱을 켠 알림이면 여기서 처리하고, 리스너로 또 오면 무시된다
    const first = lastResponse();
    // 알림이 온 시각은 보지 않는다. 한참 뒤에 눌러도 퀴즈로 간다
    const tapped = !!first && claim(first);

    // 처음 열릴 때
    (async () => {
      const url = await Linking.getInitialURL();
      const from: From = tapped ? 'notification' : url?.includes('from=share') ? 'share' : 'direct';
      logEvent('app_opened', { from, cold: true });
      if (tapped) {
        // 첫 화면이 다 뜬 다음에 이동 (루트 내비게이터가 준비되기 전에 push하면 무시된다)
        setTimeout(() => openUrlFrom(first), 400);
      }
    })();

    const onResponse = Notifications.addNotificationResponseReceivedListener((r) => {
      if (!claim(r)) return;
      pending = 'notification';
      openUrlFrom(r);
    });
    const onUrl = Linking.addEventListener('url', (e) => {
      if (e.url.includes('from=share')) pending = 'share';
    });
    // 백그라운드에서 앞으로 올 때 — 알림·링크 이벤트가 먼저 오도록 잠깐 기다린다
    let prev = AppState.currentState;
    const onState = AppState.addEventListener('change', (s) => {
      if (s === 'active' && prev !== 'active') {
        setTimeout(() => {
          logEvent('app_opened', { from: pending ?? 'direct', cold: false });
          pending = null;
        }, 600);
      }
      prev = s;
    });

    return () => {
      onResponse.remove();
      onUrl.remove();
      onState.remove();
    };
  }, []);
  return null;
}
