import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

const TICK_MS = 30_000;

/**
 * 지금 시각. 30초마다, 앱으로 돌아올 때 바뀐다. '5분 전'처럼 시간이 가면 바뀌는 글에 쓴다
 *   그리는 중에 Date.now()를 바로 읽으면 React Compiler가 처음 값을 기억해서 '방금 전'이 그대로 남는다
 */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, TICK_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && tick());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return now;
}
