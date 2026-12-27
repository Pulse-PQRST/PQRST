// 앱을 쓰기 전에 받는 동의. 문구는 i18n/ko/consent.ts, 저장은 profiles.privacy_consent_at · ai_consent_at
//   모으는 정보나 받는 곳이 바뀌면 마이그레이션으로 그 칸을 null로 되돌려 다시 받는다 (docs/schema.md)
//   React Native를 import하지 않음 (consent.test.ts)

/** 화면에 나오는 순서. age와 privacy는 privacy_consent_at 하나에 같이 저장한다 */
export const CONSENTS = ['age', 'privacy', 'ai'] as const;
export type ConsentKey = (typeof CONSENTS)[number];

interface Consented {
  privacy_consent_at: string | null;
  ai_consent_at: string | null;
}

/** 그 항목에 동의한 시각 */
export const consentedAt = (p: Consented, k: ConsentKey): string | null => (k === 'ai' ? p.ai_consent_at : p.privacy_consent_at);

/** 아직 받지 못한 동의 */
export function missingConsents(p: Consented): ConsentKey[] {
  return CONSENTS.filter((k) => !consentedAt(p, k));
}

export const hasConsented = (p: Consented): boolean => missingConsents(p).length === 0;

/** 방금 받은 동의를 저장할 칸. 전에 받은 것의 시각은 바꾸지 않는다 */
export function consentPatch(items: readonly ConsentKey[], at: string): Partial<Consented> {
  return {
    ...(items.includes('privacy') && { privacy_consent_at: at }),
    ...(items.includes('ai') && { ai_consent_at: at }),
  };
}
