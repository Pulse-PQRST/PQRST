import type { Draft, SenseDraft } from './model';

/** 문맥 뜻. 없으면 첫 뜻 */
export const mainSense = (senses: SenseDraft[]): SenseDraft | undefined => senses.find((s) => s.inContext) ?? senses[0];

/** 후보 체크. 켤 때 고른 뜻이 없으면 문맥 뜻(없으면 첫 뜻)을 고른다. 뜻이 없으면 저장할 때 빠지기 때문 */
export function setChecked<T extends Pick<Draft, 'checked' | 'senses'>>(d: T, checked: boolean): T {
  if (!checked || d.senses.some((s) => s.checked)) return { ...d, checked };
  const main = mainSense(d.senses);
  return { ...d, checked, senses: d.senses.map((s) => (s === main ? { ...s, checked: true } : s)) };
}
