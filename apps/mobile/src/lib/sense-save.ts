// 9-4 편집 '저장': 뜻 추가와 삭제의 순서
import { UserError } from './user-error.ts';

export class SenseExistsError extends UserError {}

interface Ops<T> {
  add: (n: T) => Promise<void>;
  remove: (id: string) => Promise<void>;
  restore: (id: string) => Promise<void>;
}

/**
 * 추가를 먼저 하고 지운다. 중간에 연결이 끊겨도 있던 뜻이 사라지지 않는다.
 * 지울 뜻과 겹쳐서 추가가 막히면 그때만 먼저 지우고, 그래도 하나도 추가하지 못하면 되살린다
 */
export async function saveSenses<T>(added: T[], deleted: string[], ops: Ops<T>): Promise<void> {
  const removeAll = async () => {
    for (const id of deleted) await ops.remove(id);
  };
  let removedFirst = false;
  let addedAfter = false;
  try {
    for (const n of added) {
      try {
        await ops.add(n);
      } catch (e) {
        if (!(e instanceof SenseExistsError) || removedFirst || !deleted.length) throw e;
        removedFirst = true;
        await removeAll();
        await ops.add(n);
      }
      if (removedFirst) addedAfter = true;
    }
  } catch (e) {
    // 새 뜻이 들어갔으면 되살리지 않는다 (겹치는 뜻이 둘이 된다)
    if (removedFirst && !addedAfter) await Promise.allSettled(deleted.map((id) => ops.restore(id)));
    throw e;
  }
  if (!removedFirst) await removeAll();
}
