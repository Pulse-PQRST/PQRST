// 앱을 쓰기 전에 받는 동의. 문구는 i18n/ko/consent.ts, 저장은 profiles.privacy_consent_at · ai_consent_at · quality_consent_at
//   모으는 정보나 받는 곳이 바뀌면 마이그레이션으로 그 칸을 null로 되돌려 다시 받는다 (docs/schema.md)
//   React Native를 import하지 않음 (consent.test.ts)

const REQUIRED = ['age', 'privacy', 'ai'] as const;
/** 화면에 나오는 순서. age와 privacy는 privacy_consent_at 하나에 같이 저장한다. quality만 선택이다 */
export const CONSENTS = [...REQUIRED, 'quality'] as const;
export type ConsentKey = (typeof CONSENTS)[number];

interface Consented {
  privacy_consent_at: string | null;
  ai_consent_at: string | null;
  quality_consent_at: string | null;
}

/** 필수 항목인지. 선택 항목은 동의하지 않아도 앱을 똑같이 쓴다 */
export const isRequired = (k: ConsentKey): boolean => k !== 'quality';

/** 그 항목에 동의한 시각 */
export const consentedAt = (p: Consented, k: ConsentKey): string | null =>
  k === 'ai' ? p.ai_consent_at : k === 'quality' ? p.quality_consent_at : p.privacy_consent_at;

/** 필수 동의를 모두 받았는지 */
export const hasConsented = (p: Consented): boolean => REQUIRED.every((k) => consentedAt(p, k));

/** 동의 화면에서 물을 것. 선택 항목은 이 화면을 띄우는 이유가 되지는 않지만, 띄울 때는 같이 묻는다 */
export const consentsToAsk = (p: Consented): ConsentKey[] => CONSENTS.filter((k) => !consentedAt(p, k));

/** 물은 것 가운데 필수 항목을 모두 체크했는지 */
export const canStart = (asked: readonly ConsentKey[], checked: readonly ConsentKey[]): boolean =>
  asked.every((k) => !isRequired(k) || checked.includes(k));

/**
 * 저장할 칸. 묻지 않은 칸은 건드리지 않는다.
 * 물었는데 체크하지 않은 선택 항목은 비운다 — 저장은 됐는데 답을 받지 못한 뒤 체크를 풀고 다시 누를 수 있다
 */
export function consentPatch(asked: readonly ConsentKey[], checked: readonly ConsentKey[], at: string): Partial<Consented> {
  return {
    ...(checked.includes('privacy') && { privacy_consent_at: at }),
    ...(checked.includes('ai') && { ai_consent_at: at }),
    ...(asked.includes('quality') && { quality_consent_at: checked.includes('quality') ? at : null }),
  };
}
