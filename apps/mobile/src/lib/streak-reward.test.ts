/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dueReward, firstGoal, laterDay, rewardKey, streakDots } from './streak-reward.ts';

test('홈 보상은 오늘 목표를 채웠고 아직 보여 주지 않았을 때만', () => {
  assert.equal(dueReward('u', '2026-12-28', '2026-12-29', null), null);
  assert.equal(dueReward('u', null, '2026-12-29', null), null);
  const key = dueReward('u', '2026-12-29', '2026-12-29', rewardKey('u', '2026-12-28'));
  assert.equal(key, rewardKey('u', '2026-12-29'));
  assert.equal(dueReward('u', '2026-12-29', '2026-12-29', key), null);
  // 다른 계정에서 본 것은 치지 않는다
  assert.ok(dueReward('v', '2026-12-29', '2026-12-29', key));
  // 서쪽으로 비행해 오늘 날짜가 뒤로 가도 다시 나오지 않는다
  assert.equal(dueReward('u', '2026-12-29', '2026-12-28', key), null);
});

test('결과 화면의 숫자는 그날 처음 목표를 채운 세트에서만', () => {
  const start = new Date(2026, 11, 29, 21);
  assert.equal(firstGoal(true, '2026-12-28', start), true);
  assert.equal(firstGoal(true, null, start), true);
  assert.equal(firstGoal(true, '2026-12-29', start), false); // 추가 학습
  assert.equal(firstGoal(false, '2026-12-28', start), false);
  assert.equal(firstGoal(undefined, '2026-12-28', start), false); // 세션을 닫지 못함
});

test('laterDay', () => {
  assert.equal(laterDay(null, '2026-12-29'), '2026-12-29');
  assert.equal(laterDay('2026-12-29', null), '2026-12-29');
  assert.equal(laterDay('2026-12-28', '2026-12-29'), '2026-12-29');
  assert.equal(laterDay('2026-12-29', '2026-12-28'), '2026-12-29');
  assert.equal(laterDay(null, null), null);
});

test('점은 이어 온 날만큼 오늘부터 뒤로 채우고 내일은 비운다', () => {
  const today = new Date(2026, 11, 29); // 화요일
  const dots = streakDots(3, today);
  assert.deepEqual(dots.map((d) => d.weekday), [3, 4, 5, 6, 0, 1, 2, 3]);
  assert.deepEqual(dots.map((d) => d.filled), [false, false, false, false, true, true, true, false]);
  assert.equal(streakDots(30, today).filter((d) => d.filled).length, 7);
  assert.equal(streakDots(1, today).filter((d) => d.filled).length, 1);
});
