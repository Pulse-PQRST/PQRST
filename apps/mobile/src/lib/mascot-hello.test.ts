import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ASK_AT, HELLO_END, helloFrame, LEAP_AT } from './mascot-hello.ts';

test('로고의 따옴표로 시작한다. 눈이 없고 거꾸로다', () => {
  const f = helloFrame(0);
  assert.deepEqual([f.go, f.grow, f.turn, f.eyes, f.lift], [0, 0, 180, 0, 0]);
});

test('눈을 뜬 다음에 뛰어내리고, 다 서서 인사한 다음에 묻는다', () => {
  assert.equal(helloFrame(LEAP_AT - 1).open, 1);
  assert.equal(helloFrame(2800).tilt, 21);
  const f = helloFrame(ASK_AT - 1);
  assert.deepEqual([f.go, f.grow, f.turn, f.tilt, f.open, f.lift], [1, 1, 360, 0, 1, 0]);
});

test('끝나면 바로 서서 눈을 뜨고 버튼을 내려다본다', () => {
  const f = helloFrame(HELLO_END);
  assert.deepEqual([f.go, f.turn, f.tilt, f.open, f.eyes, f.lookY, f.lift], [1, 360, 0, 1, 1, 44, 0]);
  assert.ok(Math.abs(f.squash) < 0.001);
});

test('자리나 모양이 한 번에 튀지 않는다', () => {
  for (let t = 0; t < HELLO_END; t++) {
    const a = helloFrame(t);
    const b = helloFrame(t + 1);
    assert.ok(Math.abs(b.go - a.go) < 0.003, `go ${t}`);
    assert.ok(Math.abs(b.lift - a.lift) < 0.5, `lift ${t}`);
    assert.ok(Math.abs(b.turn - a.turn) < 0.6, `turn ${t}`);
    assert.ok(Math.abs(b.squash - a.squash) < 0.02, `squash ${t}`);
    assert.ok(Math.abs(b.tilt - a.tilt) < 0.4, `tilt ${t}`);
    assert.ok(Math.abs(b.open - a.open) < 0.03, `open ${t}`);
  }
});
