import assert from 'node:assert/strict';
import { test } from 'node:test';

import { consentPatch, CONSENTS, hasConsented, missingConsents } from './consent.ts';

const AT = '2026-12-27T00:00:00.000Z';

test('둘 다 받아야 앱에 들어간다', () => {
  assert.equal(hasConsented({ privacy_consent_at: AT, ai_consent_at: AT }), true);
  assert.equal(hasConsented({ privacy_consent_at: null, ai_consent_at: AT }), false);
  assert.equal(hasConsented({ privacy_consent_at: AT, ai_consent_at: null }), false);
});

test('빠진 것만 묻는다', () => {
  assert.deepEqual(missingConsents({ privacy_consent_at: null, ai_consent_at: null }), [...CONSENTS]);
  assert.deepEqual(missingConsents({ privacy_consent_at: null, ai_consent_at: AT }), ['age', 'privacy']);
  assert.deepEqual(missingConsents({ privacy_consent_at: AT, ai_consent_at: null }), ['ai']);
});

test('물은 것만 저장한다. 전에 받은 시각은 그대로 둔다', () => {
  assert.deepEqual(consentPatch(CONSENTS, AT), { privacy_consent_at: AT, ai_consent_at: AT });
  assert.deepEqual(consentPatch(['age', 'privacy'], AT), { privacy_consent_at: AT });
  assert.deepEqual(consentPatch(['ai'], AT), { ai_consent_at: AT });
});
