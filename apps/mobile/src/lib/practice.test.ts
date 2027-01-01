/// <reference types="node" />
// 카드 연습에서 낼 카드 고르기 — `npm test`
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pickPractice, type PracticeCard } from './practice.ts';

const cards = (prefix: string, n: number, state: number, stability: number): PracticeCard[] =>
  Array.from({ length: n }, (_, i) => ({ sense_id: `${prefix}${i}`, state, stability }));
const weak = (n: number) => cards('w', n, 2, 2);
const familiar = (n: number) => cards('f', n, 2, 30);
const fresh = (n: number) => cards('n', n, 0, 0);
const count = (ids: string[], prefix: string) => ids.filter((id) => id.startsWith(prefix)).length;
const none = new Set<string>();

test('약한 카드 5장과 익숙한 카드 5장. 안 배운 카드는 모자랄 때만', () => {
  for (let i = 0; i < 50; i++) {
    const { ids } = pickPractice([...weak(20), ...familiar(20), ...fresh(20)], none);
    assert.deepEqual([ids.length, new Set(ids).size], [10, 10]);
    assert.deepEqual([count(ids, 'w'), count(ids, 'f')], [5, 5]);
  }
});

test('모자라면 서로 채우고, 그다음 안 배운 카드로 채운다', () => {
  const a = pickPractice([...weak(20), ...familiar(2), ...fresh(5)], none).ids;
  assert.deepEqual([count(a, 'w'), count(a, 'f'), count(a, 'n')], [8, 2, 0]);
  const b = pickPractice([...weak(2), ...familiar(3), ...fresh(20)], none).ids;
  assert.deepEqual([count(b, 'w'), count(b, 'f'), count(b, 'n')], [2, 3, 5]);
  assert.equal(pickPractice(fresh(3), none).ids.length, 3);
  assert.deepEqual(pickPractice([], none).ids, []);
});

test('다시 배우는 카드(state 3)는 stability가 커도 약한 카드', () => {
  const { ids } = pickPractice([...cards('r', 5, 3, 30), ...familiar(20)], none);
  assert.equal(count(ids, 'r'), 5);
});

test("모두 '알아요'면 한 바퀴를 다 돌 때까지 같은 카드가 나오지 않는다", () => {
  const pool = [...weak(15), ...familiar(10), ...fresh(5)];
  let known = new Set<string>();
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    const set = pickPractice(pool, known);
    seen.push(...set.ids);
    known = new Set([...set.known, ...set.ids]);
  }
  assert.equal(new Set(seen).size, 30);
  const again = pickPractice(pool, known);
  assert.equal(again.ids.length, 10);
  assert.equal(again.known.size, 0, '새 바퀴');
});

test('남은 카드부터 내고 모자란 만큼만 알던 카드로 채운다. 다른 태그나 언어의 기록은 남긴다', () => {
  const pool = weak(12);
  const known = new Set([...pool.slice(0, 9).map((c) => c.sense_id), 'other']);
  const set = pickPractice(pool, known);
  for (const id of ['w9', 'w10', 'w11']) assert.ok(set.ids.includes(id));
  assert.equal(set.ids.length, 10);
  assert.deepEqual([...set.known], ['other']);
});
