// 온보딩 튜토리얼을 보는 중인지 — 설정은 튜토리얼 앞에서 저장하므로, 도중에 프로필을 새로 받아도(다시 연결됨 등) 홈으로 넘어가지 않게 붙잡는다
//   기기에 저장하지 않는다. 도중에 앱을 끄면 다시 열 때 바로 홈이 나온다
import { useSyncExternalStore } from 'react';

let touring = false;
const listeners = new Set<() => void>();

export function setTouring(next: boolean) {
  if (next === touring) return;
  touring = next;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const isTouring = () => touring;

export const useTouring = () => useSyncExternalStore(subscribe, isTouring, isTouring);
