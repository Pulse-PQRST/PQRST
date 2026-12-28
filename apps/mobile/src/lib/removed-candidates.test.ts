import assert from 'node:assert/strict';
import { test } from 'node:test';

import { markRemoved, type SavedFrom } from './removed-candidates.ts';

const from = (norm_key: string, deleted = false): SavedFrom => ({ senses: { deleted_at: deleted ? '2026-12-28' : null, expressions: { norm_key: deleted ? '' : norm_key } } });
const states = (candidates: { state: string; norm_key: string }[], contexts: SavedFrom[]) => markRemoved(candidates, contexts).map((x) => x.state);

test('markRemoved: 저장했다가 지운 표현만 removed', () => {
  const list = [
    { state: 'saved', norm_key: 'a' },
    { state: 'saved', norm_key: 'b' },
    { state: 'pending', norm_key: 'c' },
  ];
  assert.deepEqual(states(list, [from('a'), from('b')]), ['saved', 'saved', 'pending']);
  assert.deepEqual(states(list, [from('a'), from('b', true)]), ['saved', 'removed', 'pending']);
  assert.deepEqual(states(list, [from('a', true), from('b', true)]), ['removed', 'removed', 'pending']);
});

test('markRemoved: 뜻 하나만 지웠으면 남아 있는 표현', () => {
  assert.deepEqual(states([{ state: 'saved', norm_key: 'a' }], [from('a', true), from('a')]), ['saved']);
});

test('markRemoved: 다른 꼴에 합쳐 저장된 것이 섞였으면 가리지 않는다', () => {
  const list = [
    { state: 'saved', norm_key: 'わかる' },
    { state: 'saved', norm_key: 'b' },
  ];
  assert.deepEqual(states(list, [from('分かる'), from('b', true)]), ['saved', 'saved']);
});

test('markRemoved: 지운 것이 없으면 다른 꼴에 합쳐 저장된 것도 그대로', () => {
  assert.deepEqual(states([{ state: 'saved', norm_key: 'わかる' }], [from('分かる')]), ['saved']);
  assert.deepEqual(states([{ state: 'saved', norm_key: 'a' }], []), ['saved']);
});
