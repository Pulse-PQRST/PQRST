/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SenseExistsError, saveSenses } from './sense-save.ts';

/** 뜻 목록을 흉내 낸다. 같은 뜻이 있으면 SenseExistsError, fail에 있는 뜻은 연결 오류 */
function fake(initial: string[], fail: string[] = []) {
  const alive = new Set(initial);
  const log: string[] = [];
  return {
    alive,
    log,
    ops: {
      add: async (n: string) => {
        if (alive.has(n)) throw new SenseExistsError(n);
        if (fail.includes(n)) throw new Error('network');
        alive.add(n);
        log.push(`+${n}`);
      },
      remove: async (id: string) => {
        alive.delete(id);
        log.push(`-${id}`);
      },
      restore: async (id: string) => {
        alive.add(id);
        log.push(`~${id}`);
      },
    },
  };
}

test('겹치지 않으면 추가한 뒤에 지운다', async () => {
  const f = fake(['a']);
  await saveSenses(['b'], ['a'], f.ops);
  assert.deepEqual(f.log, ['+b', '-a']);
});

test('지운 뜻과 겹치는 뜻을 추가할 수 있다', async () => {
  const f = fake(['a']);
  await saveSenses(['a', 'b'], ['a'], f.ops);
  assert.deepEqual([...f.alive], ['a', 'b']);
  assert.deepEqual(f.log, ['-a', '+a', '+b']);
});

test('추가하다 연결이 끊기면 있던 뜻은 그대로', async () => {
  const f = fake(['a'], ['b']);
  await assert.rejects(saveSenses(['b'], ['a'], f.ops), /network/);
  assert.deepEqual([...f.alive], ['a']);
});

test('먼저 지웠는데 추가하지 못하면 되살린다', async () => {
  const f = fake(['a', 'x']);
  // x는 지우지 않은 뜻이라 지운 뒤에도 겹친다
  await assert.rejects(saveSenses(['x'], ['a'], f.ops), SenseExistsError);
  assert.deepEqual([...f.alive].sort(), ['a', 'x']);
});

test('새 뜻이 하나라도 들어갔으면 지운 뜻을 되살리지 않는다', async () => {
  const f = fake(['a'], ['b']);
  await assert.rejects(saveSenses(['a', 'b'], ['a'], f.ops), /network/);
  assert.deepEqual(f.log, ['-a', '+a']);
});

test('지울 뜻이 없는데 겹치면 그대로 오류', async () => {
  const f = fake(['a']);
  await assert.rejects(saveSenses(['a'], [], f.ops), SenseExistsError);
  assert.deepEqual(f.log, []);
});
