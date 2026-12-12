// H1 `app_opened{from: notification · share · direct}` (plan.md §9) + 알림을 누르면 퀴즈로
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { logEvent } from './events';

type From = 'notification' | 'share' | 'direct';

function openUrlFrom(response: Notifications.NotificationResponse | null) {
  const url = response?.notification.request.content.data?.url;
  if (typeof url === 'string' && url.startsWith('/')) router.push(url as '/quiz');
}

export function AppOpenedTracker() {
  useEffect(() => {
    let pending: From | null = null;

    // 처음 열릴 때
    (async () => {
      const response = await Notifications.getLastNotificationResponseAsync();
      const url = await Linking.getInitialURL();
      const recent = response && Date.now() - response.notification.date < 60_000;
      const from: From = recent ? 'notification' : url?.includes('from=share') ? 'share' : 'direct';
      logEvent('app_opened', { from, cold: true });
      if (recent) {
        // 첫 화면이 다 뜬 다음에 이동 (루트 내비게이터가 준비되기 전에 push하면 무시된다)
        setTimeout(() => openUrlFrom(response), 400);
        Notifications.clearLastNotificationResponseAsync().catch(() => {});
      }
    })();

    const onResponse = Notifications.addNotificationResponseReceivedListener((r) => {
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
