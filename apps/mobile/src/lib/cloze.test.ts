/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { blankFor, hasOtherKanji, rubyUnits, sizedSentence, targetRanges } from './cloze.ts';

test('blank has as many characters as the answer, spaces kept', () => {
  assert.equal(blankFor('eau'), '___');
  assert.equal(blankFor('take off'), '____ ___');
  assert.equal(blankFor('食べた'), '＿＿＿');
  assert.equal(blankFor('a'), '_');
  assert.equal(blankFor('e\u0301te\u0301'), '___'); // 합쳐지지 않은 악센트도 한 글자
  assert.equal(blankFor(null), '___');
});

test('only the blank changes in the sentence', () => {
  assert.equal(sizedSentence('Please ___ your shoes.', 'take off'), 'Please ____ ___ your shoes.');
  assert.equal(sizedSentence('no blank', 'x'), 'no blank');
});

test('ruby units keep the sentence, size the blank and glue closing punctuation', () => {
  const units = rubyUnits([{ text: '寿司', reading: 'すし' }, { text: 'を___。' }], { answer: '食べた' });
  assert.deepEqual(units.map((u) => [u.text, u.reading, u.tail]), [
    ['寿司', 'すし', ''],
    ['を', undefined, ''],
    ['＿＿＿', undefined, '。'],
  ]);
});

test('target word: exact form first, else the kanji stem of a conjugated form', () => {
  assert.deepEqual(targetRanges('寿司を食べる。', '食べる'), [[3, 6]]);
  assert.deepEqual(targetRanges('寿司を食べた。', '食べる'), [[3, 4]]);
  assert.deepEqual(targetRanges('すしをたべた。', '食べる'), []);
  assert.deepEqual(targetRanges('かわいい猫', 'かわいい'), [[0, 4]]);
  assert.deepEqual(targetRanges('日本でこの本を買った。', '本'), [[5, 6]]);
});

test('toggle only when there is kanji besides the target', () => {
  assert.equal(hasOtherKanji('寿司を食べた。', '食べる'), true);
  assert.equal(hasOtherKanji('すしを食べた。', '食べる'), false);
});

test('flashcard front: target marked without its reading, punctuation after it not marked', () => {
  const parts = [{ text: '寿司', reading: 'すし' }, { text: 'を' }, { text: '食', reading: 'た' }, { text: 'べる。' }];
  const range = targetRanges('寿司を食べる。', '食べる');
  const units = rubyUnits(parts, { mark: range, hide: range });
  assert.deepEqual(units.map((u) => [u.text, u.reading, u.mark, u.tail, u.tailMark]), [
    ['寿司', 'すし', false, '', false],
    ['を', undefined, false, '', false],
    ['食', undefined, true, '', false],
    ['べ', undefined, true, '', false],
    ['る', undefined, true, '。', false],
  ]);
  assert.equal(rubyUnits(parts, { mark: range })[2].reading, 'た');
});

test('떨어진 문형은 조각마다 찾는다. 요미가나를 켜도 끈 것과 같은 자리', () => {
  const s = 'あまり好きじゃない。';
  assert.deepEqual(targetRanges(s, 'あまり…ない'), [[0, 3], [7, 9]]);
  assert.deepEqual(targetRanges('決して忘れない。', '決して…ない'), [[0, 3], [5, 7]]);
  assert.deepEqual(targetRanges('あまり好きだ。', 'あまり…ない'), []);
});
