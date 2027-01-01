import assert from 'node:assert/strict';
import { test } from 'node:test';

import { finishFrame, type FinishFrame, LIGHT_MS, pickShow, type Show, SHOW_MS, slipFrame } from './mascot-finish.ts';

const ALL: Show[] = ['stomp', 'eat', 'balloon', 'roll'];
const HALF = 160;

test('바로 전에 나온 것은 빼고, 나머지는 고르게 나온다', () => {
  for (const last of ALL) {
    const got = new Set([0, 0.34, 0.67, 0.999].map((r) => pickShow(r, last, true)));
    assert.deepEqual([...got].sort(), ALL.filter((s) => s !== last).sort());
  }
  assert.equal(new Set([0, 0.25, 0.5, 0.999].map((r) => pickShow(r, null, true))).size, 4);
});

test('받아먹을 표현이 없으면 eat은 나오지 않는다', () => {
  for (const last of [null, ...ALL]) for (let r = 0; r < 1; r += 0.05) assert.notEqual(pickShow(r, last, false), 'eat');
});

test('자리나 모양이 한 번에 튀지 않는다', () => {
  const limit: Partial<Record<keyof FinishFrame, number>> = {
    x: 0.6, y: 0.6, tilt: 0.6, sx: 0.02, sy: 0.02, lookX: 1.5, lookY: 1.5, open: 0.03,
    badgeX: 0.6, badgeY: 0.6, turn: 0.03, pop: 0.01, string: 0.02, swayX: 0.3, swayY: 0.3, sway: 0.3,
  };
  for (const show of ALL)
    for (const words of show === 'eat' ? [1, 2, 3] : [3])
      for (let t = 0; t < SHOW_MS[show]; t++) {
        const a = finishFrame(show, t, HALF, words);
        const b = finishFrame(show, t + 1, HALF, words);
        for (const k of Object.keys(limit) as (keyof FinishFrame)[]) assert.ok(Math.abs(b[k] - a[k]) < limit[k]!, `${show} ${words} ${k} ${t}: ${a[k]} → ${b[k]}`);
      }
});

test('끝나면 마스코트는 상자 밖에, 체크는 한가운데에 바로 서 있다', () => {
  for (const show of ['stomp', 'balloon', 'roll'] as const) {
    const f = finishFrame(show, SHOW_MS[show], HALF, 3);
    // 마스코트 폭이 28이라 반(14)보다 멀면 안 보인다. roll은 왼쪽으로 나간다
    assert.ok(Math.abs(f.x) >= HALF + 14, show);
    assert.equal(Math.sign(f.x), show === 'roll' ? -1 : 1);
    assert.ok(Math.abs(f.badgeX) < 0.1 && Math.abs(f.badgeY + 46) < 0.1 && Math.abs(f.turn) < 0.01, show);
    assert.ok(LIGHT_MS[show] < SHOW_MS[show]);
  }
});

test('표현을 다 먹으면 원래 크기로 돌아오고 쪽지는 사라진다', () => {
  for (const words of [1, 2, 3]) {
    const f = finishFrame('eat', SHOW_MS.eat, HALF, words);
    assert.ok(Math.abs(f.sx - 1) < 1e-9 && Math.abs(f.sy - 1) < 1e-9);
  }
  for (let i = 0; i < 3; i++) {
    assert.equal(slipFrame(0, i).opacity, 0);
    assert.equal(slipFrame(SHOW_MS.eat, i).opacity, 0);
  }
});
