/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { setChecked, toggleSense } from './check.ts';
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

test('꺼진 후보에서 뜻을 누르면 그 뜻만 고르고 후보를 켠다', () => {
  // 문맥 뜻은 처음부터 골라져 있다 → 눌렀을 때 꺼지면 안 된다
  const off = { checked: false, senses: [sense('a', true, true), sense('b', false)] };
  assert.equal(toggleSense(off, 'a').checked, true);
  assert.deepEqual(picked(toggleSense(off, 'a')), ['a']);
  assert.deepEqual(picked(toggleSense(off, 'b')), ['b']);
});

test('켜진 후보에서는 누른 뜻만 바뀌고, 모두 끄면 후보도 꺼진다', () => {
  const on = { checked: true, senses: [sense('a', true, true), sense('b', false)] };
  assert.deepEqual(picked(toggleSense(on, 'b')), ['a', 'b']);
  assert.equal(toggleSense(on, 'a').checked, false);
});
