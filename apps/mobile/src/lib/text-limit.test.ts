import assert from 'node:assert/strict';
import { test } from 'node:test';

import { charCount, limitText } from './text-limit.ts';

test('limitText: a full field keeps what it has', () => {
  assert.equal(limitText('ab가', 'ab각', 3), 'ab각'); // 받침이 붙는 것은 길이가 그대로
  assert.equal(limitText('ab각', 'ab가가', 3), 'ab각');
  assert.equal(limitText('abc', 'aXbc', 3), 'abc');
  assert.equal(limitText('abc', 'ab', 3), 'ab');
});

test('limitText: pasted text is cut, not the text around it', () => {
  assert.equal(limitText('', 'abcdef', 3), 'abc');
  assert.equal(limitText('ad', 'aXYZd', 4), 'aXYd');
  assert.equal(limitText('aa', 'aaaa', 3), 'aaa');
  assert.equal(limitText('ab', 'ab😀', 3), 'ab');
});

test('limitText: a longer text pasted over a selection replaces it, even in a full field', () => {
  assert.equal(limitText('abc', 'WXYZ', 3), 'WXY');
  assert.equal(limitText('abcd', 'aXYZd', 4), 'aXYd');
});

test('charCount: an emoji is one character', () => assert.equal(charCount(' a😀 '), 2));
