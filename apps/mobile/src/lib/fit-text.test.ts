import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fitSize } from './fit-text.ts';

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
