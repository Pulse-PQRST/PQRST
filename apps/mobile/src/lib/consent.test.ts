import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canStart, consentPatch, CONSENTS, consentsToAsk, hasConsented } from './consent.ts';

const AT = '2026-12-27T00:00:00.000Z';
const NONE = { privacy_consent_at: null, ai_consent_at: null, quality_consent_at: null };
const REQUIRED = { privacy_consent_at: AT, ai_consent_at: AT, quality_consent_at: null };

test('필수 동의를 모두 받아야 앱에 들어간다', () => {
  assert.equal(hasConsented(REQUIRED), true);
  assert.equal(hasConsented({ ...REQUIRED, privacy_consent_at: null }), false);
  assert.equal(hasConsented({ ...REQUIRED, ai_consent_at: null }), false);
});

test('선택 동의만으로는 앱에 들어가지 못한다', () => {
  assert.equal(hasConsented({ ...NONE, quality_consent_at: AT }), false);
});

test('빠진 필수 동의를 물을 때 선택 동의도 같이 묻는다', () => {
  assert.deepEqual(consentsToAsk(NONE), [...CONSENTS]);
  assert.deepEqual(consentsToAsk({ ...NONE, ai_consent_at: AT }), ['age', 'privacy', 'quality']);
  assert.deepEqual(consentsToAsk({ ...NONE, privacy_consent_at: AT }), ['ai', 'quality']);
});

test('선택 동의를 이미 켠 사람에게는 다시 묻지 않는다', () => {
  assert.deepEqual(consentsToAsk({ ...NONE, quality_consent_at: AT }), ['age', 'privacy', 'ai']);
});

test('선택 항목을 체크하지 않아도 시작할 수 있다', () => {
  assert.equal(canStart(CONSENTS, ['age', 'privacy', 'ai']), true);
  assert.equal(canStart(CONSENTS, [...CONSENTS]), true);
});

test('필수 항목이 하나라도 빠지면 시작할 수 없다. 체크한 개수로 세지 않는다', () => {
  assert.equal(canStart(CONSENTS, ['age', 'privacy', 'quality']), false);
  assert.equal(canStart(CONSENTS, ['privacy', 'ai', 'quality']), false);
  assert.equal(canStart(['ai', 'quality'], ['quality']), false);
});

test('체크한 것만 저장한다. 묻지 않은 칸은 건드리지 않는다', () => {
  assert.deepEqual(consentPatch(CONSENTS, [...CONSENTS], AT), { privacy_consent_at: AT, ai_consent_at: AT, quality_consent_at: AT });
  assert.deepEqual(consentPatch(['ai'], ['ai'], AT), { ai_consent_at: AT });
});

test('물었는데 체크하지 않은 선택 동의는 비운다', () => {
  assert.deepEqual(consentPatch(CONSENTS, ['age', 'privacy', 'ai'], AT), {
    privacy_consent_at: AT,
    ai_consent_at: AT,
    quality_consent_at: null,
  });
});
