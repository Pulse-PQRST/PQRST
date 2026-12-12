// 표현 정규화 — DB의 public.normalize_expression과 같은 규칙 (schema.md §6, D3)
//   NFC → 소문자 → 앞뒤 공백 제거 → 연속 공백 1칸. 악센트는 지우지 않는다 (papa ≠ papá).
export function normalizeExpression(s: string): string {
  return s.normalize("NFC").toLowerCase().trim().replace(/\s+/g, " ");
}

/** 글자 수 (서로게이트 쌍을 한 글자로) */
export function charLength(s: string): number {
  return [...s].length;
}

/**
 * 문장에서 1~maxN 단어 묶음을 정규화해서 돌려준다 (기존 뜻 조회용, schema.md §3 뜻 매칭 1단계).
 * 단어 경계: 글자·숫자·아포스트로피·하이픈 이외는 구분자.
 */
export function ngrams(text: string, maxN = 4, limit = 400): string[] {
  const words = text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}'’-]+/gu) ?? [];
  const out = new Set<string>();
  for (let n = 1; n <= maxN; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      out.add(words.slice(i, i + n).join(" "));
      if (out.size >= limit) return [...out];
    }
  }
  return [...out];
}

/** 채점용: 악센트·대소문자·문장부호·띄어쓰기 차이를 무시 (D3, plan.md F6) */
export function looseKey(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * 문장 속 표현을 빈칸으로 바꾼다 (저장 문맥 빈칸 cloze_saved).
 * 대소문자·NFC 차이는 무시하고 처음 나온 자리 하나만. 못 찾으면 null.
 */
export function blankOut(sentence: string, expression: string): { text: string; answer: string } | null {
  const s = sentence.normalize("NFC");
  const e = expression.normalize("NFC").trim();
  if (!e) return null;
  const idx = s.toLowerCase().indexOf(e.toLowerCase());
  if (idx < 0) return null;
  return { text: s.slice(0, idx) + "___" + s.slice(idx + e.length), answer: s.slice(idx, idx + e.length) };
}
