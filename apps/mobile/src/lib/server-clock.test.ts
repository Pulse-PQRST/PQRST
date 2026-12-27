import assert from 'node:assert/strict';
import { test } from 'node:test';

import { serverNow, timedFetch } from './server-clock.ts';

const reply = (headers: Record<string, string>) => timedFetch(async () => new Response('', { headers }))('https://x');
const drift = () => Math.round((serverNow() - Date.now()) / 1000);

test('the server date corrects a phone clock that is off', async () => {
  assert.equal(drift(), 0);
  await reply({ date: new Date(Date.now() - 300_000).toUTCString() });
  assert.ok(Math.abs(drift() + 300) <= 1, String(drift()));
  // Date가 없거나 이상하면 앞에서 잰 값을 그대로
  await reply({});
  await reply({ date: 'nope' });
  assert.ok(Math.abs(drift() + 300) <= 1);
});
