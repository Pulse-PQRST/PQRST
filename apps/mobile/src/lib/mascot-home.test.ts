import assert from 'node:assert/strict';
import { test } from 'node:test';

import { markShown, markStudied, mayVisit, takeStudied } from './home-visit.ts';
import { type Act, ACT_S, GREETINGS, homeFrame, PEEK_S, peekFrame, pickAct, type Stage, VISITS } from './mascot-home.ts';

const stage: Stage = {
  left: -20,
  letters: [7, 21, 31, 37, 43, 53],
  capTop: 5,
  stemTop: 4,
  lowTop: 9,
  mark: { x: 61, y: 10, scale: 0.36 },
  dot: { x: 43, y: 5 },
  card: { y: 60, right: 320, home: 60 },
  number: 30,
  check: { x: 225, y: 101 },
};
const ACTS = [...GREETINGS, ...VISITS, 'pop'] as const;
const DT = 0.004;

test('끝나면 모두 로고의 따옴표 자리에 눈 없이 거꾸로 서 있다', () => {
  for (const act of ACTS) {
    const f = homeFrame(act, ACT_S[act], stage);
    assert.ok(Math.hypot(f.x - stage.mark.x, f.y - stage.mark.y) < 0.01, `${act} 자리 ${f.x} ${f.y}`);
    assert.equal(f.turn % 360, 180, act);
    assert.ok(Math.abs(f.scale - stage.mark.scale) < 0.001, act);
    assert.deepEqual([f.eyes, f.ghost, f.clip], [0, 0, null], act);
    assert.ok(Math.abs(f.squash) < 0.05, `${act} 눌림 ${f.squash}`);
    for (const y of [...f.letters, f.number, f.check.y, f.check.squash]) assert.ok(Math.abs(y) < 0.1, `${act} ${y}`);
    assert.ok(Math.hypot(f.dot.x - stage.dot.x, f.dot.y - stage.dot.y) < 0.1 && f.dot.scale === 1, act);
  }
});

test('로고에서 나오는 것은 따옴표 자리에서 시작한다', () => {
  for (const act of [...VISITS, 'press'] as Act[]) {
    const f = homeFrame(act, 0, stage);
    assert.deepEqual([f.x, f.y, f.turn, f.eyes, f.ghost], [stage.mark.x, stage.mark.y, 180, 0, 0], act);
  }
});

test('자리와 모양이 한 번에 튀지 않는다', () => {
  for (const act of [...ACTS, 'press'] as Act[]) {
    const end = Math.min(ACT_S[act], 6);
    for (let t = 0; t + DT < end; t += DT) {
      const a = homeFrame(act, t, stage);
      const b = homeFrame(act, t + DT, stage);
      const where = `${act} ${t.toFixed(3)}`;
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 2.6, `자리 ${where}`);
      // 다 구르면 0도로 센다
      assert.ok(Math.abs(((b.turn - a.turn + 540) % 360) - 180) < 9, `회전 ${where}`);
      assert.ok(Math.abs(b.squash - a.squash) < 0.07, `눌림 ${where}`);
      assert.ok(Math.abs(b.scale - a.scale) < 0.03, `크기 ${where}`);
      assert.ok(Math.hypot(b.dot.x - a.dot.x, b.dot.y - a.dot.y) < 2.6, `점 ${where}`);
    }
  }
});

test('손을 떼는 순간 눌린 모양이 이어진다', () => {
  const held = homeFrame('press', 1, stage);
  const pop = homeFrame('pop', 0, stage);
  assert.ok(Math.abs(held.squash - pop.squash) < 0.06 && Math.abs(held.y - pop.y) < 0.6);
});

test('깨서 두리번거리다 자던 모습으로 돌아간다', () => {
  for (const t of [0, PEEK_S]) {
    const f = peekFrame(t, -7, 0.12);
    assert.ok(Math.abs(f.tilt + 7) < 0.01 && Math.abs(f.open - 0.12) < 0.01 && f.y === 0 && f.z > 0.99, `${t}`);
  }
  assert.ok(peekFrame(1.4, -7, 0.12).lookX < 0 && peekFrame(2.1, -7, 0.12).lookX > 0);
});

test('바로 전에 나온 것은 고르지 않는다', () => {
  for (const last of VISITS) for (const r of [0, 0.3, 0.7, 0.999]) assert.notEqual(pickAct(VISITS, last, r), last);
  assert.ok(GREETINGS.includes(pickAct(GREETINGS, null, 0.999)));
});

test('들른 것이면 10분에 한 번, 학습하고 오면 늘 나온다', () => {
  assert.ok(mayVisit(0, false));
  markShown(1000);
  assert.ok(!mayVisit(1000 + 9 * 60_000, false));
  assert.ok(mayVisit(1000 + 9 * 60_000, true));
  assert.ok(mayVisit(1000 + 10 * 60_000, false));
  markStudied();
  assert.deepEqual([takeStudied(), takeStudied()], [true, false]);
});
