/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { keepReady } from './profile-state.ts';

test('불러온 프로필은 새로고침이 실패해도 남는다', () => {
  const ready = { status: 'ready' };
  const error = { status: 'error' };
  const newer = { status: 'ready' };
  assert.equal(keepReady(ready, error), ready);
  assert.equal(keepReady(ready, newer), newer);
  assert.equal(keepReady({ status: 'loading' }, error), error);
  assert.equal(keepReady(error, ready), ready);
});
