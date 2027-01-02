// 웹: app_opened{from: direct} — 알림·공유로 열리는 경우가 없어서 처음 열 때와 탭이 다시 보일 때만
import { useEffect } from 'react';

import { logEvent } from './events';

export function AppOpenedTracker() {
  useEffect(() => {
    logEvent('app_opened', { from: 'direct', cold: true });
    let hidden = document.visibilityState === 'hidden';
    const onVis = () => {
      if (document.visibilityState === 'visible' && hidden) logEvent('app_opened', { from: 'direct', cold: false });
      hidden = document.visibilityState === 'hidden';
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  return null;
}

/** 알림으로 퀴즈를 여는 일이 아직 없다 */
export function useQuizOpen(_onTap: () => void) {}
