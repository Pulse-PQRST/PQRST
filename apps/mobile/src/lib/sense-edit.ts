export interface SenseEdit {
  meaning?: string;
  tip?: string;
}

/** 화면에 보일 뜻과 팁. 고치던 것이 있으면 그것 */
export function editedSense(s: { meaning: string; tip: string | null }, edit: SenseEdit = {}) {
  return { meaning: edit.meaning ?? s.meaning, tip: edit.tip ?? s.tip ?? '' };
}

/** 저장할 때 바꿀 것만. 바뀐 것이 없으면 null. 팁을 비우면 null로 지운다 */
export function sensePatch(s: { meaning: string; tip: string | null }, edit?: SenseEdit) {
  const now = editedSense(s, edit);
  const meaning = now.meaning.trim();
  const tip = now.tip.trim();
  const patch: { meaning?: string; tip?: string | null } = {};
  if (meaning !== s.meaning) patch.meaning = meaning;
  if (tip !== (s.tip ?? '')) patch.tip = tip || null;
  return Object.keys(patch).length ? patch : null;
}
