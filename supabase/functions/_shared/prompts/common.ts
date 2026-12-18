// 프롬프트·저장 코드가 같이 쓰는 것: 언어 이름, 뜻 단위 문법 정보(grammar) 모양과 정리 함수

export const LANG_NAMES: Record<string, string> = {
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  ja: "Japanese",
  zh: "Chinese",
  ko: "Korean",
};

export const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** 뜻마다 붙는 문법 정보. 언어마다 쓰는 키가 다르다 (docs/schema.md 'grammar 키') */
export type Grammar = Partial<
  Record<"gender" | "article" | "plural" | "verb_class" | "adj_class" | "measure_word", string>
>;

const GRAMMAR_KEYS = ["gender", "article", "plural", "verb_class", "adj_class", "measure_word"] as const;

/** 아는 키의 빈칸 아닌 글자만 남긴다. gender는 m·f·n만, 값은 40자까지 */
export function cleanGrammar(v: unknown): Grammar {
  const out: Grammar = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const k of GRAMMAR_KEYS) {
    const x = (v as Record<string, unknown>)[k];
    if (typeof x === "string" && x.trim()) out[k] = x.trim().slice(0, 40);
  }
  if (out.gender && !["m", "f", "n"].includes(out.gender)) delete out.gender;
  return out;
}
