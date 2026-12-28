import { deepStrictEqual, rejects, strictEqual } from 'node:assert';
import { test } from 'node:test';

import { isNetworkError, isOffline, setProbe, subscribeConnection, trackFetch } from './connection.ts';

const settle = () => new Promise((r) => setTimeout(r, 0));

test('offline only when the check also fails, and back online with any response', async () => {
  let up = false;
  let answer: () => Promise<Response> = async () => {
    throw new TypeError('Network request failed');
  };
  const seen: boolean[] = [];
  const off = subscribeConnection(() => seen.push(isOffline()));
  const f = trackFetch((() => answer()) as typeof fetch);
  setProbe(async () => {
    if (!up) throw new TypeError('Network request failed');
  });

  up = true; // 서버는 되는데 이 요청만 실패 (파일 읽기 등)
  await rejects(f('x'));
  await settle();
  strictEqual(isOffline(), false);

  up = false;
  await rejects(f('x'));
  await settle();
  strictEqual(isOffline(), true);

  await rejects(f('x')); // 또 실패해도 한 번만 알림
  await settle();
  answer = async () => new Response(null, { status: 500 });
  await f('x');
  strictEqual(isOffline(), false);
  deepStrictEqual(seen, [true, false]);
  off();
});

test('a late failed check does not hide a response that came meanwhile', async () => {
  let fail = () => {};
  setProbe(() => new Promise((_, no) => (fail = () => no(new TypeError('Network request failed')))));
  await rejects(trackFetch((async () => Promise.reject(new TypeError('Network request failed'))) as typeof fetch)('x'));
  await trackFetch((async () => new Response(null)) as typeof fetch)('x');
  fail();
  await settle();
  strictEqual(isOffline(), false);
});

test('a request we cancelled ourselves is not a connection problem', async () => {
  let checked = 0;
  setProbe(async () => {
    checked++;
  });
  const abort = new AbortController();
  abort.abort();
  await rejects(trackFetch((async () => Promise.reject(new Error('aborted'))) as typeof fetch)('x', { signal: abort.signal }));
  strictEqual(checked, 0);
});

test('isNetworkError', () => {
  for (const e of [
    { name: 'AuthRetryableFetchError', message: '', status: 0 },
    { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' },
    { message: 'TypeError: Network request failed' },
    'TypeError: Failed to fetch',
  ])
    strictEqual(isNetworkError(e), true);
  for (const e of [
    { name: 'AuthRetryableFetchError', message: 'HTTP 503', status: 503 },
    { name: 'AuthApiError', message: 'Invalid login credentials' },
    { message: 'permission denied' },
    null,
    undefined,
    '',
  ])
    strictEqual(isNetworkError(e), false);
});
