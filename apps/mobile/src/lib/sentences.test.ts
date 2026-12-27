/// <reference types="node" />
// 1-3 문장 나누기 — `npm test`
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { joinSentences, needsSelection, splitSentences, stripSharedUrls } from './sentences.ts';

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

test('titles, months, figures, companies and era marks do not end a sentence', () => {
  for (const x of [
    'We climbed Mt. Fuji last summer.',
    'Gov. Newsom signed it on Jan. 5 in public.',
    'See Fig. 3 and Chap. 4 first.',
    'Smith et al. Proposed a new model.',
    'Apple Inc. Shares fell.',
    'Vive en EE. UU. Desde 2010.',
    'Murió en el 44 a. C. en Roma.',
  ])
    assert.deepEqual(splitSentences(x), [x]);
  // 숫자 앞이 아닌 달, 소문자 mt는 약자가 아니다
  assert.deepEqual(splitSentences('It ends in Dec. Then we rest.'), ['It ends in Dec.', 'Then we rest.']);
  assert.deepEqual(splitSentences('I need a rep. He said no.'), ['I need a rep.', 'He said no.']);
});

test('a text wrapped in quotes as a whole is split inside', () => {
  const text = 'I froze. Then I laughed! It was fine.';
  const parts = ['I froze.', 'Then I laughed!', 'It was fine.'];
  assert.deepEqual(splitSentences(stripSharedUrls(`"${text}"\n https://example.com/a#:~:text=I`)), parts);
  assert.deepEqual(splitSentences(`“${text}”`), parts);
  assert.deepEqual(splitSentences('「行くよ。早く来て。」'), ['行くよ。', '早く来て。']);
  // 앞뒤 따옴표가 따로인 글, 한 문장뿐인 글, 긴 글 속 짧은 대사는 그대로
  assert.deepEqual(splitSentences('"Hi. Yo," he said. "Bye. Now."'), ['"Hi. Yo," he said.', '"Bye. Now."']);
  assert.deepEqual(splitSentences('“I froze.”'), ['“I froze.”']);
  assert.deepEqual(splitSentences('He came in.\n“Hi. I am Tom.”'), ['He came in.', '“Hi. I am Tom.”']);
  // 여러 줄이어도 보내지 못할 만큼 길면 나눈다
  const long = Array.from({ length: 12 }, () => 'This sentence is thirty chars.').join(' ');
  assert.equal(splitSentences(`“${long}”\nExcerpt From A Book`).length, 13);
});

test('lines broken inside Chinese or Japanese are joined without a space', () => {
  const back = (s: string) => joinSentences(splitSentences(s));
  assert.equal(back('今日は天\n気がいい'), '今日は天気がいい');
  assert.equal(back('在图书馆学\n习中文，非常努力。'), '在图书馆学习中文，非常努力。');
  assert.equal(back('「おはよう。」「元気？」'), '「おはよう。」「元気？」');
  assert.equal(back('오늘은\n날씨가 좋다'), '오늘은 날씨가 좋다');
  assert.equal(back('I am\nTom'), 'I am Tom');
  // 끝이나 앞이 따옴표·말줄임표여도 안쪽 글자로 본다
  assert.equal(back('他说：“走吧。”\n我就走了。'), '他说：“走吧。”我就走了。');
  assert.equal(back('那个……\n我不知道。'), '那个……我不知道。');
  assert.equal(back('我走了。\n“好。”'), '我走了。“好。”');
  assert.equal(back('“Go on…”\n“I will.”'), '“Go on…” “I will.”');
});

test('an emoji after the end mark stays with its sentence', () => {
  assert.deepEqual(splitSentences('This is so good! 😂'), ['This is so good! 😂']);
  assert.deepEqual(splitSentences('Happy birthday! ❤️'), ['Happy birthday! ❤️']);
  assert.deepEqual(splitSentences('So good!\n👩‍💻🇰🇷'), ['So good! 👩‍💻🇰🇷']);
  assert.equal(needsSelection('最高だった。✨', 300), false);
  assert.deepEqual(splitSentences("No way!😂 That's wild."), ['No way!😂', "That's wild."]);
  assert.deepEqual(splitSentences('No way! 😂😂 i love it'), ['No way! 😂😂', 'i love it']);
  assert.deepEqual(splitSentences('I ❤️ New York. It rocks.'), ['I ❤️ New York.', 'It rocks.']);
  assert.deepEqual(splitSentences('最高！😂次も行く。'), ['最高！😂', '次も行く。']);
  assert.equal(joinSentences(['最高！😂', '次も行く。']), '最高！😂次も行く。');
  assert.equal(joinSentences(['No way!😂', 'Wild.']), 'No way!😂 Wild.');
});

test('p.m. and U.S. end a sentence only before a word that starts one', () => {
  assert.deepEqual(splitSentences('He came at 5 p.m. He was tired.'), ['He came at 5 p.m.', 'He was tired.']);
  assert.deepEqual(splitSentences('She lives in the U.S. The rent is high.'), ['She lives in the U.S.', 'The rent is high.']);
  assert.deepEqual(splitSentences('See you at 5 p.m. Tuesday.'), ['See you at 5 p.m. Tuesday.']);
  assert.deepEqual(splitSentences('The U.S. Army left.'), ['The U.S. Army left.']);
  assert.deepEqual(splitSentences('Try a classic, e.g. The Hobbit.'), ['Try a classic, e.g. The Hobbit.']);
});
