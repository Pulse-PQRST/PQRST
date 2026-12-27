/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { highlightParts, type HighlightTarget, lineUnits } from './highlight.ts';

const show = (s: string, xs: (string | null | undefined)[]) =>
  highlightParts(s, xs)
    .map((p) => (p.mark ? `[${p.text}]` : p.text))
    .join('');

test('표현이 나온 자리만 나눈다. 여러 개여도 문장 순서대로', () => {
  assert.equal(show('They tried to play down the report under scrutiny.', ['under scrutiny', 'play down']), 'They tried to [play down] the report [under scrutiny].');
});

test('대소문자와 아포스트로피 모양이 달라도 찾고, 원래 글자를 그대로 보여 준다', () => {
  assert.equal(show('Don’t Give up.', ["don't", 'give up']), '[Don’t] [Give up].');
});

test('겹치거나 맞닿은 자리는 하나로 잇는다', () => {
  assert.equal(show('take care of it', ['take care of', 'care']), '[take care of] it');
  assert.equal(show('東京駅', ['東京', '駅']), '[東京駅]');
});

test('떨어진 문형(连…都)은 조각마다 칠한다. 한 조각이라도 없으면 칠하지 않는다', () => {
  assert.equal(show('他连饭都没吃', ['连…都']), '他[连]饭[都]没吃');
  assert.equal(show('他连饭没吃', ['连…都']), '他连饭没吃');
  // 뒤 조각은 앞 조각 다음에서 찾는다
  assert.equal(show('都说他连饭都没吃', ['连...都']), '都说他[连]饭[都]没吃');
});

test('일본어 활용형은 한자 줄기를 칠한다 (요미가나를 켰을 때와 같은 자리)', () => {
  assert.equal(show('昨日すしを食べた。', ['食べる']), '昨日すしを[食]べた。');
  assert.equal(show('毎朝、電車に乗り換えます。', ['乗り換える']), '毎朝、電車に[乗り換]えます。');
  assert.equal(show('食べる前に食べた。', ['食べる']), '[食べる]前に食べた。');
  assert.equal(show('もうした。', ['する']), 'もうした。');
});

test('다른 낱말 속 한자는 건너뛴다. 거기밖에 없으면 그 자리', () => {
  assert.equal(show('日本でこの本を買った。', ['本']), '日本でこの[本]を買った。');
  assert.equal(show('食事の前に食べた。', ['食べる']), '食事の前に[食]べた。');
  assert.equal(show('日本に行く。', ['本']), '日[本]に行く。');
  assert.equal(show('吃饭以前吃药', ['吃']), '[吃]饭以前吃药');
});

test('못 찾거나 비어 있으면 문장 그대로', () => {
  assert.deepEqual(highlightParts('Hola.', ['adiós', '', null, undefined, '…']), [{ text: 'Hola.', mark: false }]);
  assert.deepEqual(highlightParts('', ['a']), []);
});

test('형광 조각은 줄이 바뀔 수 있는 곳마다 나누고, 이어 붙이면 그대로다', () => {
  assert.deepEqual(lineUnits('bumped into'), ['bumped', ' ', 'into']);
  assert.deepEqual(lineUnits("l'eau"), ["l'eau"]);
  assert.deepEqual(lineUnits('乗り換え'), ['乗', 'り', '換', 'え']);
  assert.deepEqual(lineUnits(''), []);
  for (const x of ['Tシャツ を着る', '¿Me pasas  la papa?']) assert.equal(lineUnits(x).join(''), x);
});

test('줄이 바뀐 표현도 칠하되 줄바꿈은 칠하지 않는다', () => {
  assert.deepEqual(highlightParts('decided to put\noff the vote', ['put off']), [
    { text: 'decided to ', mark: false },
    { text: 'put', mark: true },
    { text: '\n', mark: false },
    { text: 'off', mark: true },
    { text: ' the vote', mark: false },
  ]);
});

test('여러 문장짜리 글에서는 표현을 뽑은 문장의 자리를 칠한다. 그 문장에 없으면 글 전체에서', () => {
  const text = '公園の計画を延期\n\n倉庫街を公園に変える計画。';
  const within = '倉庫街を公園に変える計画。';
  const show = (xs: HighlightTarget[]) => highlightParts(text, xs).map((p) => (p.mark ? `[${p.text}]` : p.text)).join('');
  assert.equal(show([{ expression: '公園', within }, { expression: '計画', within }]), '公園の計画を延期\n\n倉庫街を[公園]に変える[計画]。');
  assert.equal(show([{ expression: '延期', within }]), '公園の計画を[延期]\n\n倉庫街を公園に変える計画。');
  assert.equal(show([{ expression: '公園', within: '글에 없는 문장' }]), '[公園]の計画を延期\n\n倉庫街を公園に変える計画。');
  assert.equal(show([{ expression: '公園', within: null }]), '[公園]の計画を延期\n\n倉庫街を公園に変える計画。');
});
