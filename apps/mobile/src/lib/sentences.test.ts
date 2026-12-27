/// <reference types="node" />
// 1-3 문장 나누기 — `npm test`
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findExpression, joinSentences, needsSelection, sentenceWith, splitSentences, stripSharedUrls } from './sentences.ts';

test('splits on . ! ? … followed by space and on newlines', () => {
  assert.deepEqual(splitSentences('I froze. Then I laughed! Why? Well…  Ok'), [
    'I froze.',
    'Then I laughed!',
    'Why?',
    'Well…',
    'Ok',
  ]);
  assert.deepEqual(splitSentences('line one\nline two'), ['line one', 'line two']);
});

test('keeps decimals and inner dots', () => {
  assert.deepEqual(splitSentences('It costs 3.5 euros. Yes.'), ['It costs 3.5 euros.', 'Yes.']);
  assert.deepEqual(splitSentences('I was born in 1999. Then I moved.'), ['I was born in 1999.', 'Then I moved.']);
});

test('does not split after abbreviations, initials and dotted acronyms', () => {
  const one = [
    'Habló el Sr. López ayer.',
    'Mr. Smith met Dr. Kim yesterday.',
    'J. K. Rowling wrote it.',
    'He lives in the U.S. now.',
    'See you at 5 p.m. tomorrow.',
    'Llegó la Sra. García, i.e. la jefa.',
    'Read p. 12 first.',
  ];
  for (const s of one) assert.deepEqual(splitSentences(s), [s]);
  // 대명사 I, 숫자 앞이 아닌 No.는 문장 끝으로 본다
  assert.deepEqual(splitSentences('So did I. Then we left.'), ['So did I.', 'Then we left.']);
  assert.deepEqual(splitSentences('See No. 5 please. No. I refuse.'), ['See No. 5 please.', 'No.', 'I refuse.']);
});

test('French abbreviations and elisions', () => {
  assert.deepEqual(splitSentences('M. Dupont est là. Mme Roy arrive.'), ['M. Dupont est là.', 'Mme Roy arrive.']);
  for (const s of ["J'ai vu Mme. Roy hier.", 'Mlle. Petit et MM. Roy et Blanc sont là.', 'César meurt en 44 av. J.-C. à Rome.']) {
    assert.deepEqual(splitSentences(s), [s]);
  }
  assert.deepEqual(splitSentences("Ça va ? L'eau est froide !"), ['Ça va ?', "L'eau est froide !"]);
});

test('does not split when the next word starts lowercase', () => {
  assert.deepEqual(splitSentences('It was approx. five meters.'), ['It was approx. five meters.']);
  assert.deepEqual(splitSentences('Wait… what? No way.'), ['Wait… what?', 'No way.']);
});

test('list numbers stay with their sentence', () => {
  assert.deepEqual(splitSentences('1. Buy milk. 2. Call mom.'), ['1. Buy milk.', '2. Call mom.']);
});

test('quotes and brackets: closing mark stays with the sentence, no split inside', () => {
  assert.deepEqual(splitSentences('He said "Stop." Then he left.'), ['He said "Stop."', 'Then he left.']);
  assert.deepEqual(splitSentences('“I froze. Then I laughed.” She smiled.'), ['“I froze. Then I laughed.”', 'She smiled.']);
  assert.deepEqual(splitSentences('(See above.) Next one.'), ['(See above.)', 'Next one.']);
  assert.deepEqual(splitSentences('「こんにちは。」と言った。'), ['「こんにちは。」と言った。']);
  assert.deepEqual(splitSentences('「はい。」「いいえ。」'), ['「はい。」', '「いいえ。」']);
  assert.deepEqual(splitSentences('“你好。”他说。我走了。'), ['“你好。”他说。', '我走了。']);
});

test('an unclosed quote does not swallow the rest of the line', () => {
  assert.deepEqual(splitSentences('He said “wait. Then he left. Bye.'), ['He said “wait.', 'Then he left.', 'Bye.']);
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

test('stripSharedUrls: drops the source link Android apps append', () => {
  // Chrome: 고른 문장 + 다음 줄에 출처 링크
  const chrome = '"I froze when he said it."\n https://example.com/a#:~:text=I%20froze';
  assert.equal(stripSharedUrls(chrome), '"I froze when he said it."');
  assert.equal(needsSelection(stripSharedUrls(chrome), 300), false);
  // 같은 줄 끝에 붙은 링크
  assert.equal(stripSharedUrls('Me quedé en blanco. https://x.es/p'), 'Me quedé en blanco.');
  // 링크뿐이면 빈 문자열 (직접 붙여넣기 화면)
  assert.equal(stripSharedUrls('https://example.com/a'), '');
  // 문장 중간 링크와 링크 없는 글은 그대로
  assert.equal(stripSharedUrls('Open https://x.com now.'), 'Open https://x.com now.');
  assert.equal(stripSharedUrls('line one\nline two'), 'line one\nline two');
});

test('mm is a unit, not an abbreviation; MM. is', () => {
  assert.deepEqual(splitSentences('The gap is 5 mm. Next we cut it.'), ['The gap is 5 mm.', 'Next we cut it.']);
  assert.equal(splitSentences('Voici MM. Roy et Blanc.').length, 1);
});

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
