import { useCallback, useRef } from 'react';

/**
 * 같은 것을 여러 번 새로 받을 때, 먼저 부른 응답이 늦게 와서 새 내용을 옛 내용으로 되돌리지 않게 한다
 *   begin(): 부를 때마다 하나 받아 두고, 응답이 오면 불러 본다. 이미 받은 것보다 앞서 부른 것이면 true (버린다)
 *   dropPending(): 지금까지 부른 것을 모두 버린다. 저장해서 내용이 바뀐 때
 * 마지막에 부른 것만 쓰면, 응답이 확인 간격보다 늦을 때 하나도 쓰지 못한다
 */
export function useInOrder() {
  const asked = useRef(0);
  const got = useRef(0);
  const begin = useCallback(() => {
    const n = ++asked.current;
    return () => {
      if (n <= got.current) return true;
      got.current = n;
      return false;
    };
  }, []);
  const dropPending = useCallback(() => {
    got.current = asked.current;
  }, []);
  return { begin, dropPending };
}
