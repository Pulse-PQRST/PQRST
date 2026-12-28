/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { currentStreak, isStaleSession, studiedOn } from './streak.ts';

test('오늘이나 어제까지 했으면 그대로, 그보다 오래됐으면 0', () => {
  assert.equal(currentStreak(5, '2026-12-27', '2026-12-27'), 5);
  assert.equal(currentStreak(5, '2026-12-31', '2027-01-01'), 5);
  assert.equal(currentStreak(5, '2026-12-25', '2026-12-27'), 0);
  assert.equal(currentStreak(0, null, '2026-12-27'), 0);
});

test('날짜가 뒤로 가도(시간대 이동) 끊긴 것으로 보지 않는다', () => {
  assert.equal(currentStreak(5, '2026-12-28', '2026-12-27'), 5);
  assert.equal(studiedOn('2026-12-28', '2026-12-27'), true);
  assert.equal(studiedOn('2026-12-27', '2026-12-27'), true);
  assert.equal(studiedOn('2026-12-26', '2026-12-27'), false);
  assert.equal(studiedOn(null, '2026-12-27'), false);
});

test('자정을 넘긴 퀴즈는 그대로, 이틀이 지나면 오늘로 잇는다', () => {
  const started = new Date(2026, 11, 28, 23, 50);
  assert.equal(isStaleSession(started, new Date(2026, 11, 29, 23, 59)), false);
  assert.equal(isStaleSession(started, new Date(2026, 11, 30, 0, 1)), true);
});
