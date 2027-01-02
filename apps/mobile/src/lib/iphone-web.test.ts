import assert from 'node:assert/strict';
import { test } from 'node:test';

import { iphoneWeb, kakaoExternal } from './iphone-web.ts';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';

test('iPhone에서 어떻게 열었는지 가른다', () => {
  const safari = `${IOS} Version/18.5 Mobile/15E148 Safari/604.1`;
  assert.equal(iphoneWeb(safari, false), 'safari');
  assert.equal(iphoneWeb(safari, true), 'ready');
  assert.equal(iphoneWeb(`${IOS} Mobile/15E148`, true), 'ready');
  assert.equal(iphoneWeb(`${IOS} Mobile/15E148 KAKAOTALK 11.2.0`, false), 'kakao');
  assert.equal(iphoneWeb(`${IOS} CriOS/140.0 Mobile/15E148 Safari/604.1`, false), 'other');
  assert.equal(iphoneWeb(`${IOS} Mobile/15E148 Instagram 300.0`, false), 'other');
  assert.equal(iphoneWeb('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36', false), 'ready');
  assert.equal(iphoneWeb('Mozilla/5.0 (Linux; Android 16) Chrome/140.0 Mobile Safari/537.36', false), 'ready');
});

test('카카오톡에서 Safari로 여는 주소는 원래 주소를 감싼다', () => {
  assert.equal(kakaoExternal('https://a.app/?x=1&y=2'), 'kakaotalk://web/openExternal?url=https%3A%2F%2Fa.app%2F%3Fx%3D1%26y%3D2');
});
