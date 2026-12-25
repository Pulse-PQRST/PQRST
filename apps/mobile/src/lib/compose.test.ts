/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { composeSituation } from './compose.ts';

test('deck wording: only the situation is left', () => {
  assert.equal(
    composeSituation("기차 안에서 직원에게 대전 도착 시간을 묻는 상황입니다. 'get to'를 넣어 한 문장을 써 보세요.", 'get to'),
    '기차 안에서 직원에게 대전 도착 시간을 묻는 상황입니다.',
  );
});

test('older wordings never show the expression', () => {
  const cases: [string, string, string][] = [
    ['신발을 벗는다고 써 보세요. (take off 사용)', 'take off', '신발을 벗는다고 써 보세요.'],
    ["영수증을 달라고 써 보세요. 'receipt'를 사용하세요.", 'receipt', '영수증을 달라고 써 보세요.'],
    ["무엇을 먹었는지, '음식(comida)'을 사용해 써 보세요.", 'comida', "무엇을 먹었는지, '음식'을 사용해 써 보세요."],
    ["떠올리며 'prescindir de'를 사용해 문장을 써 보세요.", 'prescindir', '떠올리며 문장을 써 보세요.'],
    ['장점을 말하는 상황입니다. not only ... but also를 써서 써 보세요.', 'not only … but also', '장점을 말하는 상황입니다.'],
    ['오늘의 stay 계획입니다.', 'stay', '오늘의 ___ 계획입니다.'],
  ];
  for (const [text, expression, want] of cases) assert.equal(composeSituation(text, expression), want);
});

test('a situation without the expression is unchanged', () => {
  const text = '친구에게 생일 카드를 보내면서 진심을 전하는 상황입니다.';
  assert.equal(composeSituation(text, '心をこめて'), text);
  assert.equal(composeSituation('카드를 사용해 결제하는 상황입니다.', 'pay'), '카드를 사용해 결제하는 상황입니다.');
});
