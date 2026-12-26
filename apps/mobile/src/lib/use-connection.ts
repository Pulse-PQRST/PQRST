// 연결 상태(lib/connection.ts)를 화면에서 쓰는 훅
import { useEffect, useRef, useSyncExternalStore } from 'react';

import { isOffline, subscribeConnection } from './connection';

export const useOffline = () => useSyncExternalStore(subscribeConnection, isOffline, isOffline);

/** 끊겼다가 다시 연결되면 부른다 (못 불러온 것 다시 불러오기) */
export function useReconnected(run: () => void) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => subscribeConnection(() => !isOffline() && latest.current()), []);
}
