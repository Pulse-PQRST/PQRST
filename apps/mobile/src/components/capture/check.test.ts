/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setChecked } from './check.ts';
import type { SenseDraft } from './model';

const sense = (key: string, checked: boolean, inContext = false) => ({ key, checked, inContext }) as SenseDraft;
const picked = (d: { senses: SenseDraft[] }) => d.senses.filter((s) => s.checked).map((s) => s.key);

test('뜻을 모두 끈 후보를 다시 켜면 문맥 뜻을 고른다', () => {
  const d = setChecked({ checked: false, senses: [sense('a', false), sense('b', false, true)] }, true);
  assert.equal(d.checked, true);
  assert.deepEqual(picked(d), ['b']);
});

test('문맥 뜻이 없으면 첫 뜻', () => {
  assert.deepEqual(picked(setChecked({ checked: false, senses: [sense('a', false), sense('b', false)] }, true)), ['a']);
});

test('이미 고른 뜻이 있으면 그대로. 끌 때도 고른 뜻을 기억한다', () => {
  const d = { checked: true, senses: [sense('a', true), sense('b', false, true)] };
  const off = setChecked(d, false);
  assert.equal(off.checked, false);
  assert.deepEqual(picked(setChecked(off, true)), ['a']);
});
