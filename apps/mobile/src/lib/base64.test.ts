import assert from 'node:assert/strict';
import { test } from 'node:test';

import { base64ToBytes } from './base64.ts';

test('base64ToBytes matches Buffer for random bytes of every length mod 3', () => {
  for (let n = 0; n < 50; n++) {
    const bytes = new Uint8Array(n).map((_, i) => (i * 37 + n * 11) & 0xff);
    const b64 = Buffer.from(bytes).toString('base64');
    assert.deepEqual([...base64ToBytes(b64)], [...bytes], `length ${n}`);
  }
});

test('base64ToBytes ignores line breaks and accepts base64url', () => {
  const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0xfb, 0xff]);
  const b64 = Buffer.from(bytes).toString('base64');
  assert.deepEqual([...base64ToBytes(b64.slice(0, 4) + '\n' + b64.slice(4))], [...bytes]);
  assert.deepEqual([...base64ToBytes(Buffer.from(bytes).toString('base64url'))], [...bytes]);
});
