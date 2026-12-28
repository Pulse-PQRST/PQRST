// 표현을 저장하거나 고치거나 지우면 홈의 최근 저장, 저장 목록, 표현 상세에 바로 알린다
//   화면은 돌아올 때 새로 불러오지만, 그동안 지운 표현이나 옛 뜻이 남아 있거나 '저장한 표현이 없어요'가 보인다
import { useEffect, useRef } from 'react';

type Change = { added: true } | { edited: string } | { deleted: string };

const listeners = new Set<(x: Change) => void>();

export const libraryChanged = (x: Change) => listeners.forEach((l) => l(x));

/** 지웠으면 목록에서 빼고, 저장했는데 목록이 비어 있었으면 null(불러오는 중)로 */
export function applyChange<T extends { id: string }>(list: T[] | null, x: Change): T[] | null {
  if ('deleted' in x) return list && list.filter((e) => e.id !== x.deleted);
  if ('edited' in x) return list;
  return list?.length ? list : null;
}

export function useLibraryChanges(listener: (x: Change) => void) {
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => {
    const l = (x: Change) => latest.current(x);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
}
