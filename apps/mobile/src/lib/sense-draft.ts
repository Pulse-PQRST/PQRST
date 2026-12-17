// 9-4 편집에서 '+ 뜻 추가'로 적은 뜻 — 편집 '저장'을 눌러야 DB에 들어간다 (12/17, 취소하면 버림)
//   뜻 추가 화면(add-sense, 시스템 모달)과 편집 화면이 표현 id로 주고받는다. 저장소에 남기지 않음
export interface DraftSense {
  key: string;
  meaning: string;
  example: string;
}

const drafts = new Map<string, DraftSense[]>();

export function addDraftSense(expressionId: string, s: Omit<DraftSense, 'key'>) {
  const list = drafts.get(expressionId) ?? [];
  drafts.set(expressionId, [...list, { ...s, key: `new:${Date.now()}:${list.length}` }]);
}

export function getDraftSenses(expressionId: string): DraftSense[] {
  return drafts.get(expressionId) ?? [];
}

export function removeDraftSense(expressionId: string, key: string) {
  drafts.set(
    expressionId,
    (drafts.get(expressionId) ?? []).filter((d) => d.key !== key),
  );
}

export function clearDraftSenses(expressionId: string) {
  drafts.delete(expressionId);
}
