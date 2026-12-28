// 저장한 뒤 지운 표현. candidates.state는 지워도 'saved'로 남아 있어서, 이 글에서 저장한 뜻이 지워졌는지로 가린다
//   아무것도 불러오지 않아 node 테스트로 돌린다

/** 이 글을 문맥으로 저장한 뜻 (contexts → senses → expressions) */
export interface SavedFrom {
  senses: { deleted_at: string | null; expressions: { norm_key: string } | null } | null;
}

/** 저장했다가 지운 후보의 state를 'removed'로. 다른 꼴에 합쳐 저장된 것(わかる → 分かる)은 norm_key가 다르다. 그런 것이 섞여 있으면 저장된 것으로 둔다 */
export function markRemoved<C extends { state: string; norm_key: string }>(candidates: C[], from: SavedFrom[]): C[] {
  if (!from.some((x) => x.senses?.deleted_at)) return candidates;
  const live = new Set(from.flatMap((x) => (x.senses && !x.senses.deleted_at ? [x.senses.expressions?.norm_key] : [])));
  const known = new Set(candidates.map((x) => x.norm_key));
  if ([...live].some((k) => k !== undefined && !known.has(k))) return candidates;
  return candidates.map((x) => (x.state === 'saved' && !live.has(x.norm_key) ? { ...x, state: 'removed' } : x));
}
