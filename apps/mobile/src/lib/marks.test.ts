/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { markedParts } from './marks.ts';

const show = (text: string, marks?: [number, number][] | null) =>
  markedParts(text, marks).map((p) => (p.mark ? `[${p.text}]` : p.text)).join('');

test('bold parts by position', () => {
  assert.equal(show('신발을 벗어 주세요.', [[4, 6]]), '신발을 [벗어] 주세요.');
  assert.equal(show('저는 더 이상 담배를 피우지 않아요.', [[3, 7], [12, 19]]), '저는 [더 이상] 담배를 [피우지 않아요].');
  assert.equal(show('잘 먹겠습니다', [[0, 7]]), '[잘 먹겠습니다]');
});

test('no marks or marks that do not fit: plain text', () => {
  const text = '가격을 올려요.';
  for (const marks of [undefined, null, [], [[4, 99]], [[5, 4]], [[4, 6], [2, 3]]] as ([number, number][] | null | undefined)[]) {
    assert.deepEqual(markedParts(text, marks), [{ text, mark: false }]);
  }
});
