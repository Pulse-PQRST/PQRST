import assert from 'node:assert/strict';
import { test } from 'node:test';

import { initialPicks, pickedTextOf, planShareText, selectionProps } from './share-text.ts';

test('한 문장이고 300자 이하면 바로 보낸다', () => {
  assert.deepEqual(planShareText('We called off the picnic.'), {
    text: 'We called off the picnic.',
    over: false,
    select: false,
    sentences: [],
  });
});

test('받은 글이 없으면 고르기도 없다 (직접 붙여넣기)', () => {
  assert.deepEqual(planShareText(''), { text: '', over: false, select: false, sentences: [] });
});

test('두 문장이면 전체를 고른 채로 시작하고, 고른 문장만 이어 붙인다', () => {
  const plan = planShareText('I gave up. She did not.');
  assert.deepEqual(plan.sentences, ['I gave up.', 'She did not.']);
  assert.deepEqual(initialPicks(plan), [true, true]);
  assert.equal(pickedTextOf(plan, [true, true]), 'I gave up. She did not.');
  assert.equal(pickedTextOf(plan, [false, true]), 'She did not.');
  assert.equal(pickedTextOf(plan, [false, false]), '');
});

test('300자를 넘으면 한 문장이어도 고르기를 보이고, 아무것도 고르지 않은 채로 시작한다', () => {
  const one = planShareText('a'.repeat(301));
  assert.deepEqual([one.over, one.select, initialPicks(one)], [true, true, [false]]);
  assert.equal(planShareText('a'.repeat(300)).select, false);
  // 이모지는 한 글자로 센다
  assert.equal(planShareText('😀'.repeat(300)).over, false);
});

test('share_selection에 남기는 값', () => {
  assert.deepEqual(selectionProps([true, false, true], 42, false), {
    sentences_total: 3,
    sentences_selected: 2,
    chars: 42,
    edited: false,
  });
});
