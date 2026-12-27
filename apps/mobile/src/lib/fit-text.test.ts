import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fitSize, isLong, shorten } from './fit-text.ts';

test('짧은 말은 그대로 둔다', () => {
  assert.equal(fitSize('bump into', 46.8, 303), 46.8);
  assert.equal(fitSize('take something for granted', 46.8, 303), 46.8);
});

test('긴 단어는 한 줄에 들어가게 줄인다', () => {
  // 실제로 잰 폭 (굵은 시스템 글꼴, 글자 크기 = 1)
  for (const [word, em] of [
    ['accommodation', 7.61],
    ['misunderstanding', 8.56],
    ["l'approvisionnement", 9.65],
    ['desafortunadamente', 9.9],
    ['die Wohnungsbesichtigung', 11.18],
    ['Geschwindigkeitsbegrenzung', 14.03],
  ] as const) {
    const size = fitSize(word, 46.8, 303);
    assert.ok(size * em <= 303, `${word} ${size}`);
    assert.ok(size * em > 303 * 0.88, `${word} 너무 작다 ${size}`);
  }
});

test('하이픈 뒤에서는 줄이 바뀌고, 한글과 일본어는 줄이지 않는다', () => {
  assert.equal(fitSize('state-of-the-art', 46.8, 303), 46.8);
  assert.equal(fitSize('어처구니없어하다', 46.8, 303), 46.8);
  assert.equal(fitSize('お邪魔します、失礼します', 46.8, 303), 46.8);
});

test('낱말·짧은 뜻은 길지 않고, 세 줄을 넘는 문장은 길다', () => {
  for (const short of ['take something for granted', '당연하게 여기다, 고마운 줄 모르다', 'お先に失礼します', '你吃饭了吗']) {
    assert.equal(isLong(short), false, short);
  }
  for (const long of [
    'I would have come to the party if you had told me earlier',
    '내일 비가 올지도 모르니 우산을 가져가는 게 좋아, 늦지 않게 나가자',
    '明日は雨が降るかもしれないから、傘を持って行ったほうがいいよ',
  ]) {
    assert.equal(isLong(long), true, long);
  }
});

test('알림 제목에 넣을 긴 문장은 앞부분만 남긴다. 낱말 중간에서 자르지 않는다', () => {
  assert.equal(shorten('take something for granted'), 'take something for granted');
  assert.equal(shorten('I would have come to the party if you had told me earlier'), 'I would have come to the…');
  assert.equal(shorten('明日は雨が降るかもしれないから、傘を持って行ったほうがいいよ'), '明日は雨が降るかもしれないか…');
});
