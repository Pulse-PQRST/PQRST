// 두 번 누르기 막기 — 버튼이 있던 자리에 다른 버튼이 나타나면 두 번째 누름이 거기 닿는다 ('뜻 보기' 자리의 '어려움')
import { useCallback, useEffect, useRef } from 'react';

const SETTLE_MS = 400;

/** 화면에 나오거나 key가 바뀌고 잠깐 지났으면 true. 그전의 누름은 무시한다 */
export function useSettled(key?: string | number): () => boolean {
  const since = useRef(0);
  useEffect(() => {
    since.current = Date.now();
  }, [key]);
  return useCallback(() => Math.abs(Date.now() - since.current) >= SETTLE_MS, []);
}
