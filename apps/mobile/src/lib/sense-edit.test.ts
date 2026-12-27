import assert from 'node:assert/strict';
import { test } from 'node:test';

import { editedSense, repeatedMeaning, sensePatch } from './sense-edit.ts';

const sense = { meaning: '포기하다', tip: 'give up + -ing' };

test('손대지 않았거나 앞뒤 공백만 다르면 바꿀 것이 없다', () => {
  assert.equal(sensePatch(sense), null);
  assert.equal(sensePatch(sense, { meaning: ' 포기하다 ', tip: 'give up + -ing ' }), null);
  assert.equal(sensePatch({ meaning: '포기하다', tip: null }, { tip: '  ' }), null);
});

test('바뀐 칸만 담는다', () => {
  assert.deepEqual(sensePatch(sense, { meaning: '그만두다 ' }), { meaning: '그만두다' });
  assert.deepEqual(sensePatch(sense, { tip: '뒤에 동명사' }), { tip: '뒤에 동명사' });
});

test('팁을 비우면 지운다', () => {
  assert.deepEqual(sensePatch(sense, { tip: ' ' }), { tip: null });
});

test('입력칸에는 고치던 글자 그대로', () => {
  assert.deepEqual(editedSense(sense, { meaning: '' }), { meaning: '', tip: 'give up + -ing' });
  assert.deepEqual(editedSense({ meaning: 'a', tip: null }), { meaning: 'a', tip: '' });
});

test('an edited meaning cannot repeat another one', () => {
  const bank = { meaning: '은행', changed: false };
  assert.equal(repeatedMeaning([bank, { meaning: ' 은행 ', changed: true }], []), '은행');
  assert.equal(repeatedMeaning([bank, { meaning: '강둑', changed: true }], ['강둑']), '강둑');
  assert.equal(repeatedMeaning([bank, { meaning: '강둑', changed: true }], []), null);
  // 전부터 겹쳐 있던 뜻은 다른 뜻을 고칠 때 막지 않는다
  assert.equal(repeatedMeaning([bank, bank, { meaning: '둑', changed: true }], []), null);
  assert.equal(repeatedMeaning([{ meaning: '', changed: true }, { meaning: ' ', changed: true }], []), null);
});
