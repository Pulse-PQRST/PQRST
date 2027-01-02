// 웹: app_opened{from: notification · direct} + 알림을 누르면 퀴즈로 (앱은 app-opened.tsx)
//   앱이 꺼져 있었으면 서비스 워커(public/sw.js)가 주소에 붙여서 열고, 떠 있었으면 메시지를 보낸다
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { logEvent } from './events';

const HANDLED_KEY = 'push.opened';

/**
 * 알림이 앱을 켰으면 그 문구, 아니면 null. 한 번만 준다
 *   주소는 라우터가 그대로 남겨 둔다. iOS가 쉬던 웹앱을 다시 불러와도 또 퀴즈로 가지 않게 누른 시각을 적어 둔다
 *   컴포넌트 안에서 모듈 변수로 하면 React Compiler가 읽기와 비우기의 순서를 바꾼다
 */
function takeOpened(): string | null {
  const q = new URLSearchParams(window.location.search);
  const at = q.get('at');
  if (q.get('from') !== 'notification' || !at || localStorage.getItem(HANDLED_KEY) === at) return null;
  localStorage.setItem(HANDLED_KEY, at);
  return q.get('copy') ?? '';
}

/** 떠 있는 퀴즈 화면이 알림을 받는 곳 (app-opened.tsx와 같다) */
let openQuiz: (() => void) | null = null;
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

function goToQuiz() {
  if (!openQuiz) return router.push({ pathname: '/quiz', params: { from: 'notification' } });
  router.dismissTo('/quiz');
  openQuiz();
}

const copyProp = (copy: string) => (copy ? { copy } : {});

export function AppOpenedTracker() {
  useEffect(() => {
    const first = takeOpened();
    logEvent('app_opened', first === null ? { from: 'direct', cold: true } : { from: 'notification', cold: true, ...copyProp(first) });
    // 첫 화면이 다 뜬 다음에 이동
    if (first !== null) setTimeout(goToQuiz, 400);

    let tapped: string | null = null;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'notification') return;
      tapped = typeof e.data.copy === 'string' ? e.data.copy : '';
      goToQuiz();
    };
    let hidden = document.visibilityState === 'hidden';
    const onVisible = () => {
      const now = document.visibilityState === 'hidden';
      if (now) tapped = null;
      // 다시 보인 것과 누른 알림은 어느 쪽이 먼저 올지 모른다. 잠깐 기다린다
      else if (hidden)
        setTimeout(() => {
          logEvent('app_opened', tapped === null ? { from: 'direct', cold: false } : { from: 'notification', cold: false, ...copyProp(tapped) });
          tapped = null;
        }, 600);
      hidden = now;
    };
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined;
    worker?.addEventListener('message', onMessage);
    worker?.startMessages();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      worker?.removeEventListener('message', onMessage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return null;
}
