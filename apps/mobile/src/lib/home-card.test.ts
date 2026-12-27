import assert from 'node:assert/strict';
import { test } from 'node:test';

import { quizCard } from './home-card.ts';

const status = (x: object) => ({ remaining: 0, fresh: 0, done: 0, goal_met: null, overdue: 0, extra: false, ...x });

test('아직 못 불러왔으면 불러오는 중이거나 실패. 전에 불러온 것이 있으면 실패해도 그대로 둔다', () => {
  assert.equal(quizCard(null, false, null).kind, 'loading');
  assert.equal(quizCard(null, true, 3).kind, 'failed');
  assert.equal(quizCard(status({ remaining: 4 }), true, 3).kind, 'left');
});

test('남은 문제가 있으면 저장 수와 상관없이 풀 수 있다', () => {
  for (const n of [null, 0, 3]) assert.equal(quizCard(status({ remaining: 4 }), false, n).kind, 'left');
});

test('저장한 표현이 없으면 저장부터 안내한다', () => {
  assert.equal(quizCard(status({}), false, 0).kind, 'first');
  assert.equal(quizCard(status({ extra: true }), false, 0).kind, 'first');
});

test('남은 문제가 없으면 추가 학습, 풀 카드도 없으면 기본 덱. 최근 저장을 모르면 기다린다', () => {
  const next = (x: object, n: number | null) => {
    const card = quizCard(status(x), false, n);
    return card.kind === 'finished' ? card.next : card.kind;
  };
  assert.equal(next({ extra: true, done: 5 }, 3), 'extra');
  assert.equal(next({ extra: false }, 3), 'decks');
  assert.equal(next({ extra: true }, null), null);
});
