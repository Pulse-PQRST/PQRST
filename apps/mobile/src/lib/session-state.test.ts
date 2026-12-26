/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

import { canReuseAccount, sessionStatus } from './session-state.ts';

test('연결이 안 돼서 갱신하지 못한 것은 계정 없음이 아니다', () => {
  assert.equal(sessionStatus({}, null), 'ready');
  assert.equal(sessionStatus(null, null), 'none');
  assert.equal(sessionStatus(null, new AuthRetryableFetchError('Network request failed', 0)), 'offline');
  assert.equal(sessionStatus(null, new AuthApiError('revoked', 400, 'refresh_token_not_found')), 'none');
});

test('가입은 이미 이메일이 있는 다른 계정을 덮어쓰지 않는다', () => {
  assert.equal(canReuseAccount({ id: 'a' }, null), true);
  assert.equal(canReuseAccount({ id: 'a', email: 'x@y.z' }, null), false);
  assert.equal(canReuseAccount({ id: 'a', email: 'x@y.z' }, 'a'), true); // 가입은 됐고 온보딩 저장만 실패
});
