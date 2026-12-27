import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ask, currentAsk, tell } from './ask.ts';

test('ask resolves with the button pressed and closes', async () => {
  const yes = ask('제목', '본문', '삭제', { destructive: true });
  assert.equal(currentAsk()?.destructive, true);
  assert.equal(currentAsk()?.cancel, undefined);
  currentAsk()?.answer(true);
  assert.equal(await yes, true);
  assert.equal(currentAsk(), null);
});

test('overlapping asks are shown one at a time, each with its own answer', async () => {
  const a = ask('A', '', 'ok');
  const b = ask('B', '', 'ok');
  const first = currentAsk();
  assert.equal(first?.title, 'A');
  first?.answer(false);
  first?.answer(true); // 두 번째 누름은 무시 — B에 답하면 안 됨
  assert.equal(currentAsk()?.title, 'B');
  currentAsk()?.answer(true);
  assert.deepEqual(await Promise.all([a, b]), [false, true]);
});

test('closing the window without a button is neither yes nor no', async () => {
  const x = ask('제목', '', 'ok', { cancel: '바로 학습하기' });
  currentAsk()?.answer(null);
  assert.equal(await x, null);
});

test('tell has no cancel button', async () => {
  const done = tell('안내', '본문', '확인');
  assert.equal(currentAsk()?.cancel, null);
  currentAsk()?.answer(true);
  await done;
  assert.equal(currentAsk(), null);
});
