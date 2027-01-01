/// <reference types="node" />
// 퀴즈 '다시' 재출제 — `npm test`
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { QuizItem } from '@/lib/quiz';

import type { Outcome } from './model';
import { advance, firstAttempts, isLast, missedCards, newSet, progress, spreadSentences } from './queue.ts';

const item = (id: string, type: QuizItem['type'] = 'flashcard') => ({ quiz_item_id: id, card_id: `c-${id}`, type, expression: id, prompt: {} }) as QuizItem;
const out = (it: QuizItem, rating?: 1 | 2 | 3): Outcome => ({ item: it, answer: null, rating, result: null });

test("플래시카드 '다시'(1)만 맨 뒤에 다시 붙고, 학습 횟수도 1 늘어난다", () => {
  const a = item('a');
  const set = newSet('s', [a, item('b')], { 'c-a': 2 });
  const again = advance(set, out(a, 1))!;
  assert.equal(again.index, 1);
  assert.deepEqual(again.queue.map((x) => x.item.quiz_item_id), ['a', 'b', 'a']);
  assert.notEqual(again.queue[2].key, again.queue[0].key);
  assert.deepEqual(again.reps, { 'c-a': 3 });
  assert.deepEqual([set.queue.length, set.reps['c-a']], [2, 2], '원래 세트는 그대로');
  // 어려움·쉬움·건너뛰기
  for (const o of [out(a, 2), out(a, 3), undefined]) assert.deepEqual(advance(set, o), { ...set, index: 1 });
});

test("진행 숫자: '다시'는 전체 수도 앞 숫자도 늘리지 않고, 끝까지 가면 꽉 찬다", () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => item(id));
  let set = newSet('s', [a, b, c], {});
  assert.deepEqual(progress(set), { at: 1, total: 3 });
  set = advance(set, out(a, 1))!; // 다시
  assert.deepEqual(progress(set), { at: 1, total: 3 });
  set = advance(set, out(b, 3))!;
  assert.deepEqual(progress(set), { at: 2, total: 3 });
  set = advance(set)!; // 건너뛰기
  assert.deepEqual(progress(set), { at: 3, total: 3 });
  set = advance(set, out(a, 1))!; // 마지막 한 장을 또 다시
  assert.deepEqual(progress(set), { at: 3, total: 3 });
  assert.equal(advance(set, out(a, 3)), null);
});

test("몰랐던 카드: 누른 횟수대로, 같으면 나온 순서로. 바로 안 카드는 없다", () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => item(id));
  const list = missedCards([out(a, 1), out(b, 3), out(c, 1), out(d, 1), out(a, 3), out(c, 1), out(d, 3), out(c, 3)]);
  assert.deepEqual(list.map((x) => [x.item.quiz_item_id, x.times]), [['c', 2], ['a', 1], ['d', 1]]);
  assert.deepEqual(missedCards([out(b, 3)]), []);
});

test('빈칸·작문은 틀려도 다시 붙지 않고, 마지막 문제였으면 끝난다', () => {
  const c = item('c', 'cloze_saved');
  const set = newSet('s', [c], {});
  assert.equal(isLast(set), true);
  assert.equal(advance(set, { item: c, answer: '', result: null }), null);
  assert.equal(advance(set), null);
});

test("마지막 카드도 '다시'면 이어지고, 여러 번 붙여도 key가 겹치지 않는다", () => {
  const a = item('a');
  let set = newSet('s', [a], {});
  for (let i = 0; i < 3; i++) {
    assert.equal(isLast(set), true);
    set = advance(set, out(a, 1))!;
  }
  assert.deepEqual([set.index, set.queue.length, set.reps['c-a']], [3, 4, 3]);
  assert.equal(new Set(set.queue.map((x) => x.key)).size, 4);
  assert.equal(advance(set, out(a, 3)), null);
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

test('같은 문장에서 나온 문제는 떨어뜨리고, 나머지는 받은 순서대로 낸다', () => {
  const cloze = (id: string, sentence: string, answer: string) =>
    ({ ...item(id, 'cloze_saved'), prompt: { sentence }, model_answer: answer }) as QuizItem;
  const a1 = cloze('a1', 'The hotel was ___, so we turned back.', 'full');
  const a2 = cloze('a2', 'The hotel was full, so we ___.', 'turned back');
  const a3 = { ...item('a3'), context: 'The hotel was full, so we turned back.' } as QuizItem;
  const rest = ['b', 'c', 'd', 'e', 'f', 'g'].map((id) => cloze(id, `${id} ___`, 'x'));
  const order = (items: QuizItem[]) => spreadSentences(items).map((x) => x.quiz_item_id).join(' ');
  assert.equal(order([a1, a2, a3, ...rest]), 'a1 b c d a2 e f g a3');
  assert.equal(order(rest), 'b c d e f g');
  // 다른 문제가 모자라도 빠지는 문제는 없다
  assert.equal(order([a1, a2, rest[0]]), 'a1 b a2');
  assert.equal(order([a1, a2]), 'a1 a2');
  // 문장이 없는 문제끼리는 같은 문장으로 보지 않는다
  assert.equal(order([item('x'), item('y')]), 'x y');
});
