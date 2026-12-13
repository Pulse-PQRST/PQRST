/// <reference types="node" />
// 1-3 문장 나누기 — `npm test` (plan.md §12-I ①)
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { joinSentences, needsSelection, splitSentences } from './sentences.ts';

test('splits on . ! ? … followed by space and on newlines', () => {
  assert.deepEqual(splitSentences('I froze. Then I laughed! Why? Well…  ok'), [
    'I froze.',
    'Then I laughed!',
    'Why?',
    'Well…',
    'ok',
  ]);
  assert.deepEqual(splitSentences('line one\nline two'), ['line one', 'line two']);
});

test('keeps decimals and inner dots; abbreviation split is allowed', () => {
  assert.deepEqual(splitSentences('It costs 3.5 euros. Yes.'), ['It costs 3.5 euros.', 'Yes.']);
  assert.equal(splitSentences('Habló el Sr. López ayer.').length, 2); // 약어에서 끊김 — 이어서 고르면 됨
});

test('CJK punctuation splits without spaces; join restores', () => {
  const s = splitSentences('昨日寿司を食べた。とても美味しかった！');
  assert.deepEqual(s, ['昨日寿司を食べた。', 'とても美味しかった！']);
  assert.equal(joinSentences(s), '昨日寿司を食べた。とても美味しかった！');
  assert.equal(joinSentences(['I froze.', 'Then I laughed!']), 'I froze. Then I laughed!');
});

test('needsSelection: 2+ sentences or over the limit', () => {
  assert.equal(needsSelection('Me quedé en blanco.', 300), false);
  assert.equal(needsSelection('One. Two.', 300), true);
  assert.equal(needsSelection('a'.repeat(301), 300), true);
});

test('caps at 300 sentences', () => {
  assert.equal(splitSentences('Hi. '.repeat(400)).length, 300);
});
