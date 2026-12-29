/// <reference types="node" />
// 팔레트 대비 검사 — `npm test` (node 내장 테스트, 타입 제거 실행). 색을 바꿔도 다시 흐려지지 않게
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contrast, DARK, inSheet, LIGHT } from './palette.ts';

for (const [name, p] of [
  ['light', LIGHT],
  ['dark', DARK],
] as const) {
  const sheet = inSheet(p);
  test(`${name}: 글자 4.5:1 (바탕·카드·시트·시트 안 카드)`, () => {
    for (const fg of ['text', 'sub', 'hint'] as const)
      for (const [bgName, bg] of [
        ['bg', p.bg],
        ['fill', p.fill],
        ['sheet', sheet.bg],
        ['fill2', sheet.fill],
      ])
        assert.ok(contrast(p[fg], bg) >= 4.5, `${fg} on ${bgName}: ${contrast(p[fg], bg).toFixed(2)}`);
  });
  test(`${name}: 테두리 3:1 (바탕 위)`, () => {
    assert.ok(contrast(p.line, p.bg) >= 3, `line on bg: ${contrast(p.line, p.bg).toFixed(2)}`);
  });
  test(`${name}: 반전·메인 버튼 글자 4.5:1, 메인 버튼 7:1`, () => {
    assert.ok(contrast(p.inverseText, p.inverse) >= 4.5);
    assert.ok(contrast(p.onPrimary, p.primary) >= 7, `onPrimary: ${contrast(p.onPrimary, p.primary).toFixed(2)}`);
  });
  test(`${name}: 형광 위 글자 7:1, 밑줄 3:1, 정답·오답 글자 4.5:1`, () => {
    assert.ok(contrast(p.onHighlight, p.highlight) >= 7);
    for (const bg of [p.bg, p.fill, sheet.bg]) assert.ok(contrast(p.pen, bg) >= 3);
    for (const [fg, tint] of [
      [p.success, p.successBg],
      [p.error, p.errorBg],
    ])
      for (const bg of [p.bg, tint]) assert.ok(contrast(fg, bg) >= 4.5, `${fg} on ${bg}: ${contrast(fg, bg).toFixed(2)}`);
  });
  test(`${name}: 연속 일수(큰 글자)와 형광펜 3:1`, () => {
    assert.ok(contrast(p.text, p.streakPen) >= 3, `text on streakPen: ${contrast(p.text, p.streakPen).toFixed(2)}`);
  });
  test(`${name}: 비활성 메인 버튼 글자가 읽힘 (3:1)`, () => {
    assert.ok(contrast(p.hint, p.disabledBg) >= 3, `hint on disabledBg: ${contrast(p.hint, p.disabledBg).toFixed(2)}`);
  });
}

test('contrast 계산 확인 (흑백 21:1)', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);
});
