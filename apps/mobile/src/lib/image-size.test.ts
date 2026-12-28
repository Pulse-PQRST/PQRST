import { strictEqual } from 'node:assert';
import { test } from 'node:test';

import { uploadMaxSide } from './image-size.ts';

test('only very long captures are sent larger', () => {
  strictEqual(uploadMaxSide(1179, 2556), 1600); // 휴대폰 화면
  strictEqual(uploadMaxSide(4032, 3024), 1600); // 카메라 사진
  strictEqual(uploadMaxSide(1179, 12000), 2576); // 스크롤 캡처
  strictEqual(uploadMaxSide(157, 1600), 2576); // 한 번 줄인 뒤에도 같다
  strictEqual(uploadMaxSide(6000, 1200), 2576); // 파노라마
});
