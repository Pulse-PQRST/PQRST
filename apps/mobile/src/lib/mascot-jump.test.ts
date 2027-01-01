import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dotPop, dotSink, JUMP_MS, jumpPose, LAND_MS } from './mascot-jump.ts';

test('사흘 전 점에서 시작해 오늘 점(6)에 꼭 맞게 내려앉는다', () => {
  assert.equal(jumpPose(0).dot, 3);
  const end = jumpPose(LAND_MS);
  assert.equal(end.dot, 6);
  assert.equal(end.sink, 1);
  assert.ok(Math.abs(end.y) < 1e-9);
  assert.equal(end.turn, 360);
  assert.equal(end.curl, 1);
  assert.equal(end.shrink, 1);
  assert.equal(end.eyesGone, 1);
});

test('뛰는 동안 앞으로 가는 속도가 일정하다 (꼭대기에서 멈추지 않는다)', () => {
  for (const [at, ms] of [[400, 330], [840, 330], [1290, 640]]) {
    const steps = Array.from({ length: 9 }, (_, i) => jumpPose(at + (ms * (i + 1)) / 10).dot - jumpPose(at + (ms * i) / 10).dot);
    for (const s of steps) assert.ok(Math.abs(s - 0.1) < 1e-9, `${at}: ${s}`);
  }
});

// 1ms씩 본다. 이어지지 않는 곳이 있으면 자리는 1 이상, 눌림은 0.1쯤 한 번에 바뀐다
test('자리나 모양이 한 번에 튀지 않는다', () => {
  for (let t = 0; t < LAND_MS; t++) {
    const a = jumpPose(t);
    const b = jumpPose(t + 1);
    assert.ok(Math.abs(b.dot - a.dot) < 0.004, `dot ${t}`);
    assert.ok(Math.abs(b.y - a.y) < 0.4, `y ${t}`);
    assert.ok(Math.abs(b.squash - a.squash) < 0.02, `squash ${t}`);
  }
});

test('밟힌 점은 아래로 눌렸다가 끝에는 제자리로 온다', () => {
  assert.ok(dotSink(4, 730 + 60) > 3);
  for (let i = 0; i < 8; i++) assert.ok(Math.abs(dotSink(i, JUMP_MS)) < 0.05);
  assert.equal(dotSink(0, 800), 0);
  assert.equal(dotPop(LAND_MS), 1);
  assert.ok(dotPop(LAND_MS + 130) > 1.3);
});
