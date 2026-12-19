/// <reference types="node" />
// 퀴즈 '다시' 재출제 — `npm test`
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { QuizItem } from '@/lib/quiz';

import type { Outcome } from './model';
import { firstAttempts, requeue, toSlots } from './queue.ts';

const item = (id: string, type: QuizItem['type'] = 'flashcard') => ({ quiz_item_id: id, card_id: `c-${id}`, type }) as QuizItem;
const out = (it: QuizItem, rating?: 1 | 2 | 3): Outcome => ({ item: it, answer: null, rating, result: null });

test("플래시카드 '다시'(1)만 맨 뒤에 다시 붙는다", () => {
  const a = item('a');
  const q = toSlots([a, item('b')]);
  const q2 = requeue(q, out(a, 1));
  assert.equal(q2.length, 3);
  assert.equal(q2[2].item, a);
  assert.notEqual(q2[2].key, q2[0].key);
  assert.equal(requeue(q, out(a, 2)), q);
  assert.equal(requeue(q, out(a, 3)), q);
  assert.equal(requeue(q, undefined), q); // 건너뛰기
});

test('빈칸·작문은 다시 붙지 않는다', () => {
  const c = item('c', 'cloze_saved');
  const q = toSlots([c]);
  assert.equal(requeue(q, { item: c, answer: '', result: null }), q);
});

test('같은 카드를 여러 번 다시 붙여도 key가 겹치지 않는다', () => {
  const a = item('a');
  let q = toSlots([a]);
  for (let i = 0; i < 3; i++) q = requeue(q, out(a, 1));
  assert.equal(q.length, 4);
  assert.equal(new Set(q.map((s) => s.key)).size, 4);
});

test('결과는 문제마다 첫 결과만 (다시 → 쉬움이면 다시로 남음)', () => {
  const a = item('a');
  const b = item('b');
  const f = firstAttempts([out(a, 1), out(b, 3), out(a, 1), out(a, 3)]);
  assert.deepEqual(
    f.map((o) => [o.item.quiz_item_id, o.rating]),
    [
      ['a', 1],
      ['b', 3],
    ],
  );
});
