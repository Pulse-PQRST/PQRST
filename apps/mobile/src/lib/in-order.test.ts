import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createQueue } from './in-order.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('앞의 저장이 끝난 뒤의 값에 다음 것을 합친다', async () => {
  const inOrder = createQueue();
  let saved = { count: 2, nudge: true };
  const save = (patch: Partial<typeof saved>, ms: number) =>
    inOrder(async () => {
      const next = { ...saved, ...patch };
      await wait(ms);
      saved = next;
    });
  await Promise.all([save({ count: 4 }, 20), save({ nudge: false }, 1)]);
  assert.deepEqual(saved, { count: 4, nudge: false });
});

test('앞의 것이 실패해도 다음 것은 한다', async () => {
  const inOrder = createQueue();
  const bad = inOrder(async () => {
    throw new Error('x');
  });
  const good = inOrder(async () => 1);
  await assert.rejects(bad);
  assert.equal(await good, 1);
});
