import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findExpression, formIn, sentenceWith, shownReading } from './text-match.ts';

test('sentenceWith: one sentence, the picked context first, a whole word before a part', () => {
  const raw = 'I ate at a great place. We eat late. Never give up. Give up now.';
  assert.equal(sentenceWith('eat', [], raw), 'We eat late.');
  assert.equal(sentenceWith('give up', ['Never give up.', null], raw), 'Never give up.');
  assert.equal(sentenceWith('grea', [], raw), 'I ate at a great place.');
  assert.equal(sentenceWith('bye', [], raw), null);
  assert.equal(sentenceWith('bye', [], null), null);
  assert.equal(sentenceWith('本', [], '日本に行く。この本を買った。'), '日本に行く。');
});

test('findExpression: whole word first, curly apostrophe matches, else part of a word', () => {
  assert.equal(findExpression("Le bateau est sur l'eau.", 'eau'), 20);
  assert.equal(findExpression('Dans un an, je pars.', 'AN'), 8);
  assert.equal(findExpression('Il a changé d’avis.', "d'avis"), 12);
  assert.equal(findExpression('Two cats.', 'cat'), 4);
  assert.equal(findExpression('昨日映画を見た。', '映画'), 2);
  assert.equal(findExpression('Hello.', 'bye'), -1);
  assert.equal(findExpression('Hello.', ''), -1);
});

test('formIn: the form used in the sentence, from the blank made of the same sentence', () => {
  const s = 'Siempre duermo ocho horas.';
  assert.equal(formIn(s, [{ model_answer: 'dormí', blank: '___ mal.' }, { model_answer: 'duermo', blank: 'Siempre ___ ocho horas.' }]), 'duermo');
  // 문장을 고쳤으면 옛 문제의 정답을 쓰지 않는다
  assert.equal(formIn('Duermo poco.', [{ model_answer: 'duermo', blank: 'Siempre ___ ocho horas.' }]), null);
  assert.equal(formIn('It costs $& now.', [{ model_answer: '$&', blank: 'It costs ___ now.' }]), '$&');
  assert.equal(formIn(s, [{ model_answer: null, blank: null }]), null);
  assert.equal(formIn(s, undefined), null);
  assert.equal(formIn(null, []), null);
});

test('shownReading: hides a reading that repeats the word', () => {
  assert.equal(shownReading('うるさい', 'うるさい'), null);
  assert.equal(shownReading('おみやげ', 'お土産'), 'おみやげ');
  assert.equal(shownReading(null, 'x'), null);
});
