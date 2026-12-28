import type { Draft, SenseDraft } from './model';

/** 문맥 뜻. 없으면 첫 뜻 */
export const mainSense = (senses: SenseDraft[]): SenseDraft | undefined => senses.find((s) => s.inContext) ?? senses[0];

/** 후보 체크. 켤 때 고른 뜻이 없으면 문맥 뜻(없으면 첫 뜻)을 고른다. 뜻이 없으면 저장할 때 빠지기 때문 */
export function setChecked<T extends Pick<Draft, 'checked' | 'senses'>>(d: T, checked: boolean): T {
  if (!checked || d.senses.some((s) => s.checked)) return { ...d, checked };
  const main = mainSense(d.senses);
  return { ...d, checked, senses: d.senses.map((s) => (s === main ? { ...s, checked: true } : s)) };
}

/** 꺼진 후보에서 뜻 하나를 고른다. 화면에는 꺼진 후보의 뜻도 모두 꺼져 보이므로 이 뜻만 켠다. 켜진 후보는 그대로 */
export const startWith = <T extends Pick<Draft, 'checked' | 'senses'>>(d: T, key: string): T =>
  d.checked ? d : { ...d, checked: true, senses: d.senses.map((s) => ({ ...s, checked: s.key === key })) };

/** 펼친 뜻 누르기. 모두 끄면 후보도 꺼진다 */
export function toggleSense<T extends Pick<Draft, 'checked' | 'senses'>>(d: T, key: string): T {
  if (!d.checked) return startWith(d, key);
  const senses = d.senses.map((s) => (s.key === key ? { ...s, checked: !s.checked } : s));
  return { ...d, senses, checked: senses.some((s) => s.checked) };
}
