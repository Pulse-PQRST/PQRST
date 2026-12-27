import assert from 'node:assert/strict';
import { test } from 'node:test';

import { returnDetector } from './app-return.ts';

const run = (...states: string[]) => states.map(returnDetector());

test('뒤로 갔다 오면 한 번만 센다', () => {
  // iOS는 inactive를 거친다. Android는 바로 background
  assert.deepEqual(run('inactive', 'background', 'active', 'active'), [false, false, true, false]);
  assert.deepEqual(run('background', 'active', 'background', 'active'), [false, true, false, true]);
});

test('제어 센터나 시스템 창만 떴다 사라진 것은 세지 않는다', () => {
  assert.deepEqual(run('inactive', 'active'), [false, false]);
});

test('켠 직후의 active는 세지 않는다', () => {
  assert.deepEqual(run('active'), [false]);
});
