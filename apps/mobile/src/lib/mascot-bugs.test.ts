import assert from 'node:assert/strict';
import { test } from 'node:test';

import { glance, GLANCE_S, HUNT_S, HUNT_STILL, HUNT_W, huntFrame } from './mascot-bugs.ts';

const RUNNERS = ['net', 'hammer', 'chaser', 'chief'] as const;
const PROPS = ['phone', 'netTool', 'hammerTool', 'flag'] as const;

test('한 바퀴의 끝과 처음이 이어진다', () => {
  const a = huntFrame(HUNT_S);
  const b = huntFrame(0);
  for (const k of RUNNERS)
    for (const v of ['x', 'y', 'tilt', 'squash', 'lookX', 'lookY', 'open'] as const) assert.ok(Math.abs(a[k][v] - b[k][v]) < 0.01, `${k}.${v}`);
  for (const k of PROPS) for (const v of ['x', 'y', 'turn'] as const) assert.ok(Math.abs(a[k][v] - b[k][v]) < 0.05, `${k}.${v}`);
  assert.deepEqual([a.bug.opacity, b.bug.opacity, a.hole, b.hole], [0, 0, 0, 0]);
});

test('벌레가 폰 안에 있으면 모두 왼쪽의 폰을 본다', () => {
  for (const t of [0, 0.3, 9.2, 10, HUNT_S]) for (const k of RUNNERS) assert.ok(huntFrame(t)[k].lookX < 0, `${k} ${t}`);
});

test('깃발은 벌레가 나와 있을 때만 흔든다', () => {
  for (const t of [0, 0.4, 9.4, 10.2]) assert.equal(huntFrame(t).flag.turn, 14);
  assert.ok([1.5, 1.6, 1.7, 1.8].some((t) => Math.abs(huntFrame(t).flag.turn - 14) > 10));
});

test('자리가 한 번에 튀지 않고, 그림 칸 밖으로 나가지 않는다', () => {
  for (let t = 0; t < HUNT_S; t += 0.004) {
    const a = huntFrame(t);
    const b = huntFrame(t + 0.004);
    for (const k of RUNNERS) {
      assert.ok(Math.abs(b[k].x - a[k].x) < 1 && Math.abs(b[k].y - a[k].y) < 1.5, `${k} ${t}`);
      assert.ok(Math.abs(b[k].squash - a[k].squash) < 0.06, `${k} squash ${t}`);
    }
    for (const k of PROPS) assert.ok(Math.abs(b[k].turn - a[k].turn) < 4, `${k} ${t}`);
    if (a.bug.opacity && b.bug.opacity) assert.ok(Math.hypot(b.bug.x - a.bug.x, b.bug.y - a.bug.y) < 2.5, `bug ${t}`);
    assert.ok(a.bug.x > 15 && a.bug.x < HUNT_W - 15);
  }
});

test('손잡이를 누르면 모두 쳐다봤다가 제자리로 돌아온다', () => {
  for (const i of [0, 1, 2, 3]) {
    assert.deepEqual(glance(0, i), { look: 0, y: 0, squash: 0 });
    assert.equal(glance(1, i).look, 1);
    assert.deepEqual(glance(GLANCE_S, i), { look: 0, y: 0, squash: 0 });
    for (let s = 0; s < GLANCE_S; s += 0.004) {
      const a = glance(s, i);
      const b = glance(s + 0.004, i);
      assert.ok(Math.abs(b.y - a.y) < 1.5 && Math.abs(b.squash - a.squash) < 0.06, `${i} ${s}`);
    }
  }
});

test('멈춘 모습은 벌레를 잡은 때다', () => {
  const f = huntFrame(HUNT_STILL);
  assert.equal(f.bug.opacity, 1);
  assert.ok(Math.abs(f.netTool.turn) < 0.01);
  assert.ok(Math.abs(f.net.x - 41 - f.bug.x) < 1);
});
