import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyChange } from './library-changes.ts';

const list = [{ id: 'a' }, { id: 'b' }];

test('지운 표현은 목록에서 바로 빠진다', () => {
  assert.deepEqual(applyChange(list, { deleted: 'a' }), [{ id: 'b' }]);
  assert.equal(applyChange(null, { deleted: 'a' }), null);
});

test('저장하면 빈 목록은 불러오는 중이 되고, 있던 목록은 그대로다', () => {
  assert.equal(applyChange([], { added: true }), null);
  assert.equal(applyChange(list, { added: true }), list);
});
