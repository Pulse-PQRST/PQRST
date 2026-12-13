// 표현 정규화 — DB의 public.normalize_expression과 같은 규칙 (schema.md §6·§8, D3)
//   NFKC → 소문자 → 앞뒤 공백 제거 → 연속 공백 1칸. 전각·반각(Ｗ/W, ｶ/カ)은 같게, 악센트는 지우지 않는다 (papa ≠ papá).
export function normalizeExpression(s: string): string {
  return s.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}

/** 글자 수 (서로게이트 쌍을 한 글자로) */
export function charLength(s: string): number {
  return [...s].length;
}

/** 띄어쓰기 없이 쓰는 언어 — 뜻 매칭 n-gram을 글자 단위로 (plan.md §14.3) */
export const NO_SPACE_LANGS = new Set(["ja", "zh"]);

const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々〆]/u;

/**
 * 문장에서 기존 뜻 조회용 묶음을 정규화해서 돌려준다 (schema.md §3 뜻 매칭 1단계).
 *   - 띄어 쓰는 언어: 1~maxN 단어 묶음. 단어 경계는 글자·숫자·아포스트로피·하이픈 이외
 *   - ja·zh(또는 한자·가나 덩어리): 덩어리 안에서 1~maxN 글자 묶음. 2글자 → 1글자 → 3글자 → 4글자 순으로
 *     채워서 개수 상한(limit)에 걸려도 흔한 길이부터 남김
 */
export function ngrams(text: string, maxN = 4, limit = 400, lang?: string): string[] {
  const norm = text.normalize("NFKC").toLowerCase();
  const out = new Set<string>();
  const runs = norm.match(/[\p{L}\p{N}'’ー々〆-]+/gu) ?? [];
  const cjkRuns: string[][] = [];
  const words: string[] = [];
  for (const r of runs) {
    if (NO_SPACE_LANGS.has(lang ?? "") || CJK_CHAR.test(r)) cjkRuns.push([...r]);
    else words.push(r);
  }

  if (cjkRuns.length) {
    const order = [2, 1, 3, 4].filter((n) => n <= maxN);
    for (const n of order) {
      for (const chars of cjkRuns) {
        for (let i = 0; i + n <= chars.length; i++) {
          out.add(chars.slice(i, i + n).join(""));
          if (out.size >= limit) return [...out];
        }
      }
    }
  }
  for (let n = 1; n <= maxN; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      out.add(words.slice(i, i + n).join(" "));
      if (out.size >= limit) return [...out];
    }
  }
  return [...out];
}

/** 가타카나 → 히라가나 (ァ U+30A1 … ヶ U+30F6 → ぁ U+3041 …) */
export function kataToHira(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/**
 * 채점용: 악센트·대소문자·문장부호·띄어쓰기·전각/반각 차이를 무시 (D3, plan.md F6)
 *   - 결합 문자 제거는 라틴·그리스·키릴 글자에 붙은 것만 — 일본어 탁점·반탁점(U+3099·U+309A)은 남김 (が ≠ か)
 *   - 가타카나는 히라가나로 (ja: 가나로만 쓴 답도 정답, §14.3)
 */
export function looseKey(s: string): string {
  return kataToHira(
    s.normalize("NFKC")
      .normalize("NFD")
      .replace(/([\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\p{M}+/gu, "$1")
      .normalize("NFC"),
  )
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * 병음 채점 키 (zh, §14.3): 성조는 무시 — xíng · xing2 · xing 모두 같게. ü는 v·u로 써도 같게.
 *   looseKey가 성조 부호(결합 문자)를 지우고, 여기서 음절 끝 숫자 성조(1~5)를 지운다.
 */
export function pinyinKey(s: string): string {
  return looseKey(s.replace(/v/gi, "u")).replace(/([a-z])[1-5]/g, "$1");
}

/** 언어별 채점 키 */
export function answerKey(s: string, lang?: string): string {
  if (lang === "zh" && /^[\p{Script=Latin}\p{M}\s\d'’-]+$/u.test(s.normalize("NFD"))) return pinyinKey(s);
  return looseKey(s);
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

/**
 * 빈칸 정답 후보: 문장 속 형태 + (그 형태가 표현과 같을 때만) 읽기 — ja 가나·zh 병음으로 써도 정답 (§14.3).
 * 활용형(食べた)은 읽기(たべる)와 맞지 않으니 넣지 않음
 */
export function acceptedWithReading(answer: string, forms: string[], reading: string | null | undefined): string[] {
  const out = [answer];
  if (reading && forms.some((f) => normalizeExpression(f) === normalizeExpression(answer))) out.push(reading);
  return out;
}
