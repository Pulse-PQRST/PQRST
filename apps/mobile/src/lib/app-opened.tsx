// H1 `app_opened{from: notification · share · direct}` + 알림을 누르면 퀴즈로
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { returnDetector } from './app-return';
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

/** 누른 알림의 문구 번호 (notify-plan의 copy) */
const copyOf = (r: Notifications.NotificationResponse | null) => {
  const copy = r?.notification.request.content.data?.copy;
  return typeof copy === 'string' ? { copy } : {};
};

function lastResponse(): Notifications.NotificationResponse | null {
  try {
    return Notifications.getLastNotificationResponse();
  } catch {
    return null; // 지원하지 않는 플랫폼
  }
}

/** 떠 있는 퀴즈 화면이 알림을 받는 곳 */
let openQuiz: (() => void) | null = null;
/**
 * 퀴즈 화면이 떠 있는 동안 알림을 누르면 새 화면을 열지 않고 onTap을 부른다 (또 열면 같은 문제를 두 번 푼다).
 * 푸는 중이면 아무것도 안 하고, 끝난 화면이면 새 세트를 시작한다 (어제 결과가 남아 있을 수 있다)
 */
export function useQuizOpen(onTap: () => void) {
  const latest = useRef(onTap);
  useEffect(() => {
    latest.current = onTap;
  });
  useEffect(() => {
    const mine = () => latest.current();
    openQuiz = mine;
    return () => {
      if (openQuiz === mine) openQuiz = null;
    };
  }, []);
}

/** 앱이 만드는 알림은 모두 퀴즈로 간다 (lib/notifications.ts의 url) */
function openQuizFrom(response: Notifications.NotificationResponse | null) {
  if (response?.notification.request.content.data?.url !== '/quiz') return;
  if (!openQuiz) return router.push({ pathname: '/quiz', params: { from: 'notification' } });
  router.dismissTo('/quiz'); // 결과에서 표현 상세를 열어 뒀으면 퀴즈까지 돌아간다
  openQuiz();
}

export function AppOpenedTracker() {
  useEffect(() => {
    let pending: From | null = null;
    let pendingCopy = {};
    // 리스너보다 먼저 확인한다. 앱을 켠 알림이면 여기서 처리하고, 리스너로 또 오면 무시된다
    const first = lastResponse();
    // 알림이 온 시각은 보지 않는다. 한참 뒤에 눌러도 퀴즈로 간다
    const tapped = !!first && claim(first);

    // 처음 열릴 때
    (async () => {
      const url = await Linking.getInitialURL();
      const from: From = tapped ? 'notification' : url?.includes('from=share') ? 'share' : 'direct';
      logEvent('app_opened', { from, cold: true, ...(tapped ? copyOf(first) : {}) });
      if (tapped) {
        // 첫 화면이 다 뜬 다음에 이동 (루트 내비게이터가 준비되기 전에 push하면 무시된다)
        setTimeout(() => openQuizFrom(first), 400);
      }
    })();

    const onResponse = Notifications.addNotificationResponseReceivedListener((r) => {
      if (!claim(r)) return;
      pending = 'notification';
      pendingCopy = copyOf(r);
      openQuizFrom(r);
    });
    const onUrl = Linking.addEventListener('url', (e) => {
      if (e.url.includes('from=share')) pending = 'share';
    });
    // 백그라운드에서 앞으로 올 때 — 알림·링크 이벤트가 먼저 오도록 잠깐 기다린다
    const returned = returnDetector();
    const onState = AppState.addEventListener('change', (s) => {
      // 앱을 보는 중에 누른 알림은 연 것이 아니다. 남겨 두면 다음에 그냥 연 것이 알림으로 기록된다
      if (s === 'background') pending = null;
      if (returned(s)) {
        setTimeout(() => {
          logEvent('app_opened', { from: pending ?? 'direct', cold: false, ...(pending === 'notification' ? pendingCopy : {}) });
          pending = null;
        }, 600);
      }
    });

    return () => {
      onResponse.remove();
      onUrl.remove();
      onState.remove();
    };
  }, []);
  return null;
}
