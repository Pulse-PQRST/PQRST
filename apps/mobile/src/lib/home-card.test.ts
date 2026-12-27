import assert from 'node:assert/strict';
import { test } from 'node:test';

import { quizCard } from './home-card.ts';

const status = (x: object) => ({ remaining: 0, fresh: 0, done: 0, goal_met: null, overdue: 0, extra: false, ...x });
const ok = { quiz: false, recent: false };

test('아직 못 불러왔으면 불러오는 중이거나 실패. 전에 불러온 것이 있으면 실패해도 그대로 둔다', () => {
  assert.equal(quizCard(null, ok, null).kind, 'loading');
  assert.equal(quizCard(null, { ...ok, quiz: true }, 3).kind, 'failed');
  assert.equal(quizCard(status({ remaining: 4 }), { ...ok, quiz: true }, 3).kind, 'left');
});

test('남은 문제가 있으면 저장 수와 상관없이 풀 수 있다', () => {
  for (const n of [null, 0, 3]) assert.equal(quizCard(status({ remaining: 4 }), ok, n).kind, 'left');
});

test('저장한 표현이 없으면 저장부터 안내한다', () => {
  assert.equal(quizCard(status({}), ok, 0).kind, 'first');
  assert.equal(quizCard(status({ extra: true }), ok, 0).kind, 'first');
});

test('남은 문제가 없으면 추가 학습, 풀 카드도 없으면 기본 덱', () => {
  const next = (x: object, n: number | null, recent = false) => {
    const card = quizCard(status(x), { ...ok, recent }, n);
    return card.kind === 'finished' ? card.next : card.kind;
  };
  assert.equal(next({ extra: true, done: 5 }, 3), 'extra');
  assert.equal(next({ extra: false }, 3), 'decks');
  // 더 풀 카드가 있으면 저장한 것이 있다. 최근 저장을 기다리지 않는다
  assert.equal(next({ extra: true }, null), 'extra');
  // 없으면 '저장부터'일 수 있어 기다리고, 못 불러왔으면 막아 두지 않는다
  assert.equal(next({ extra: false }, null), null);
  assert.equal(next({ extra: false }, null, true), 'decks');
});
