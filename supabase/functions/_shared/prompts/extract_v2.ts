// 추출 프롬프트 v2 — analyze가 Haiku 5.5(effort medium, #28)를 1번 호출할 때 쓴다 (plan.md §14.2)
//   v1과 다른 점
//     - 문맥 문장을 후보마다 복사하지 않고 최상위 contexts[] (id·text·translation·is_truncated), 후보는 context_id
//     - 뜻 단위로 cefr·grammar(언어별 키)·reading(ja 히라가나·zh 병음)·tip
//     - 후보 kind (word·phrase·idiom)
//     - 문제 씨앗(cloze·compose)은 뺌 — 저장 뒤 백그라운드에서 만든다 (#28, prompts/quiz_items_v1.ts)
// 프롬프트를 바꾸면 버전을 올리고 새 파일로 (captures.prompt_version·llm_calls.prompt_version에 남음, schema.md D8)
import { nullable } from "../anthropic.ts";
import { LANG_NAMES } from "./extract_v1.ts";

export const PROMPT_VERSION = "extract-v2";

export interface ExistingSense {
  sense_id: string;
  expression: string;
  meaning: string;
}

export interface ExtractInput {
  targetLang: string;
  nativeLang: string;
  level: string;
  text: string | null; // 이미지면 null
  hasImage: boolean;
  existing: ExistingSense[];
}

/** 언어별 grammar 키 안내 (schema.md §8) */
function grammarRule(lang: string): string {
  switch (lang) {
    case "ja":
      return `"grammar": for verbs "verb_class" ("godan", "ichidan" or "irregular"); for adjectives "adj_class" ("i" or "na"); other keys null.`;
    case "zh":
      return `"grammar": for nouns "measure_word" (the usual classifier, e.g. 个, 本); other keys null.`;
    case "es":
    case "fr":
    case "de":
    case "it":
    case "pt":
      return `"grammar": for nouns "gender" ("m", "f" or "n"), "article" (the definite article, e.g. el/la, le/la, der/die/das) and "plural" (the plural form); other keys null. A noun can have a different gender per meaning (el capital / la capital) — give it per sense.`;
    default:
      return `"grammar": all keys null unless the language marks gender or classifiers.`;
  }
}

export function buildSystem(i: ExtractInput): string {
  const target = LANG_NAMES[i.targetLang] ?? i.targetLang;
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  const readingRule = i.targetLang === "ja"
    ? `"reading": the reading of the expression in hiragana for this meaning (always, even for kana-only words). A word can read differently per meaning (上手: じょうず / うわて).`
    : i.targetLang === "zh"
    ? `"reading": Hanyu Pinyin with tone marks for this meaning, syllables separated by spaces (always). A character can read differently per meaning (行: xíng / háng).`
    : `"reading": null.`;
  return `You help a ${native}-speaking learner of ${target} (CEFR ${i.level}) save expressions they met while reading or watching something.
From the input, pick the expressions worth learning and explain them in ${native}.

Rules
- Work only on ${target} text. If the input has no ${target} text, return empty lists.
- "language": the language code of the text you used ("${i.targetLang}" when it is ${target}).
- "contexts": each sentence of the input that contains a candidate, once, in order, with ids "c1", "c2", …
  - "text": the sentence copied as written. "translation": its ${native} translation.
  - "is_truncated": true if the sentence is cut off (for example at the edge of a screenshot), otherwise false.
- "candidates": 1 to 8 items, in the order they appear. Prefer multi-word expressions (idioms, phrasal verbs, collocations) over their single words when the phrase carries the meaning; do not list both the phrase and its parts unless each is useful alone.
  - "context_id": the id of the sentence where it is used.
  - "expression": exactly as written in the input (keep accents and case of the source, but no surrounding punctuation).
  - "base_form": the dictionary form (infinitive, singular, reflexive verb with "se", 食べる for 食べた, etc.). null if the same as "expression".
  - "kind": "word", "phrase" (collocation, phrasal verb) or "idiom" (meaning not from its parts).
  - "pos": one of noun, verb, adjective, adverb, phrase, idiom, other.
  - "recommended": true if the learner at ${i.level} probably does not know it yet and it is worth saving.
  - "is_easy": true if it is clearly below ${i.level} (the app folds these away). recommended and is_easy are never both true.
  - "senses": 1 to 3 meanings. The meaning used in this input comes first with "in_context": true; at most one sense has in_context true. Add other common meanings only if a learner would confuse them, with in_context false.
    - "meaning": in ${native}, short like a dictionary gloss (no full sentences).
    - ${readingRule}
    - "cefr": your estimate of the level of the expression in this meaning (the same word can be A1 in one meaning and B1 in another). Use CEFR for every language.
    - ${grammarRule(i.targetLang)}
    - "tip": one short ${native} note that helps remember or use it (a collocation, a false friend, a nuance), or null if not needed — always null for easy words.
    - "matched_sense_id": the learner already saved some meanings (listed under SAVED MEANINGS). If a sense is the same meaning as a saved one for the same expression (any inflected form), put that sense_id. If you are unsure, use null — a new meaning is safer than a wrong match.${
    i.hasImage
      ? `
- The input is a screenshot. If part of it is circled, highlighted or marked up, use only that part. Otherwise use the largest block of ${target} text. Put the text you used in "source_text".`
      : `
- "source_text": copy the input text.`
  }`;
}

export function buildUserText(i: ExtractInput): string {
  const saved = i.existing.length
    ? i.existing.map((e) => `- sense_id=${e.sense_id} | ${e.expression} | ${e.meaning}`).join("\n")
    : "(none)";
  return `SAVED MEANINGS\n${saved}\n\nINPUT\n${i.text ?? "(see the image)"}`;
}

const grammarSchema = {
  type: "object",
  properties: {
    gender: nullable({ type: "string", enum: ["m", "f", "n"] }),
    article: nullable({ type: "string" }),
    plural: nullable({ type: "string" }),
    verb_class: nullable({ type: "string", enum: ["godan", "ichidan", "irregular"] }),
    adj_class: nullable({ type: "string", enum: ["i", "na"] }),
    measure_word: nullable({ type: "string" }),
  },
  required: ["gender", "article", "plural", "verb_class", "adj_class", "measure_word"],
  additionalProperties: false,
};

export const SCHEMA = {
  type: "object",
  properties: {
    language: { type: "string" },
    source_text: { type: "string" },
    contexts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          text: { type: "string" },
          translation: { type: "string" },
          is_truncated: { type: "boolean" },
        },
        required: ["id", "text", "translation", "is_truncated"],
        additionalProperties: false,
      },
    },
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          context_id: { type: "string" },
          expression: { type: "string" },
          base_form: nullable({ type: "string" }),
          kind: { type: "string", enum: ["word", "phrase", "idiom"] },
          pos: { type: "string", enum: ["noun", "verb", "adjective", "adverb", "phrase", "idiom", "other"] },
          recommended: { type: "boolean" },
          is_easy: { type: "boolean" },
          senses: {
            type: "array",
            items: {
              type: "object",
              properties: {
                meaning: { type: "string" },
                reading: nullable({ type: "string" }),
                cefr: { type: "string", enum: ["A1", "A2", "B1", "B2", "C1", "C2"] },
                grammar: grammarSchema,
                tip: nullable({ type: "string" }),
                in_context: { type: "boolean" },
                matched_sense_id: nullable({ type: "string" }),
              },
              required: ["meaning", "reading", "cefr", "grammar", "tip", "in_context", "matched_sense_id"],
              additionalProperties: false,
            },
          },
        },
        required: ["context_id", "expression", "base_form", "kind", "pos", "recommended", "is_easy", "senses"],
        additionalProperties: false,
      },
    },
  },
  required: ["language", "source_text", "contexts", "candidates"],
  additionalProperties: false,
};

// ---------------------------------------------------------------------------
// 출력 검사 — 스키마를 지켜도 내용 규칙(개수, in_context 1개, 아는 sense_id만, context_id, ja·zh 읽기)은 코드로 한 번 더
// ---------------------------------------------------------------------------
export type Grammar = Partial<
  Record<"gender" | "article" | "plural" | "verb_class" | "adj_class" | "measure_word", string>
>;

export interface SenseOut {
  meaning: string;
  reading: string | null;
  cefr: string | null;
  grammar: Grammar;
  tip: string | null;
  in_context: boolean;
  matched_sense_id: string | null;
}

export interface CandidateOut {
  expression: string;
  base_form: string | null;
  kind: "word" | "phrase" | "idiom" | null;
  pos: string;
  recommended: boolean;
  is_easy: boolean;
  context_sentence: string | null;
  context_translation: string | null;
  context_truncated: boolean;
  senses: SenseOut[];
}

export interface ExtractOutput {
  language: string;
  source_text: string;
  candidates: CandidateOut[];
  /** 검사에서 고친 것 (llm_output에 남겨 프롬프트 개선에 씀) */
  warnings: string[];
}

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const KINDS = ["word", "phrase", "idiom"] as const;
const GRAMMAR_KEYS = ["gender", "article", "plural", "verb_class", "adj_class", "measure_word"] as const;
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const optStr = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const KANA_ONLY = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u;
const toHira = (s: string) => s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));

function cleanGrammar(v: unknown): Grammar {
  const out: Grammar = {};
  if (!v || typeof v !== "object") return out;
  for (const k of GRAMMAR_KEYS) {
    const x = optStr((v as Record<string, unknown>)[k]);
    if (x) out[k] = x;
  }
  if (out.gender && !["m", "f", "n"].includes(out.gender)) delete out.gender;
  return out;
}

/** knownSenseIds에 없는 matched_sense_id는 null로 (환각 방지) */
export function cleanOutput(raw: unknown, knownSenseIds: Set<string>, targetLang?: string): ExtractOutput {
  // deno-lint-ignore no-explicit-any
  const r = raw as any;
  const warnings: string[] = [];
  const needsReading = targetLang === "ja" || targetLang === "zh";

  const contexts = new Map<string, { text: string; translation: string | null; is_truncated: boolean }>();
  for (const c of Array.isArray(r?.contexts) ? r.contexts : []) {
    const id = str(c?.id);
    const text = str(c?.text);
    if (!id || !text || contexts.has(id)) continue;
    contexts.set(id, { text, translation: optStr(c?.translation), is_truncated: c?.is_truncated === true });
  }

  const candidates: CandidateOut[] = [];
  const seen = new Set<string>();
  for (const c of Array.isArray(r?.candidates) ? r.candidates : []) {
    const expression = str(c?.expression);
    if (!expression) continue;
    const key = (optStr(c?.base_form) ?? expression).toLowerCase();
    if (seen.has(key)) continue;

    let senses: SenseOut[] = (Array.isArray(c?.senses) ? c.senses : [])
      // deno-lint-ignore no-explicit-any
      .map((s: any) => ({
        meaning: str(s?.meaning),
        reading: optStr(s?.reading),
        cefr: LEVELS.includes(str(s?.cefr)) ? str(s.cefr) : null,
        grammar: cleanGrammar(s?.grammar),
        tip: optStr(s?.tip),
        in_context: s?.in_context === true,
        matched_sense_id: optStr(s?.matched_sense_id) && knownSenseIds.has(str(s.matched_sense_id))
          ? str(s.matched_sense_id)
          : null,
      }))
      .filter((s: SenseOut) => s.meaning)
      .slice(0, 3);
    if (!senses.length) continue;

    // in_context는 정확히 1개 (없으면 첫 번째)
    const first = Math.max(0, senses.findIndex((s) => s.in_context));
    senses = senses.map((s, i) => ({ ...s, in_context: i === first }));
    // 같은 기존 뜻에 두 번 매칭되면 뒤의 것은 새 뜻으로
    const used = new Set<string>();
    senses = senses.map((s) => {
      if (!s.matched_sense_id) return s;
      if (used.has(s.matched_sense_id)) return { ...s, matched_sense_id: null };
      used.add(s.matched_sense_id);
      return s;
    });
    // 읽기: ja·zh만. 가나로만 된 일본어 표현은 비어 있으면 표현 자체(히라가나)로 채움, 그 밖에 빈 것은 경고
    const form = optStr(c?.base_form) ?? expression;
    senses = senses.map((s) => {
      if (!needsReading) return { ...s, reading: null };
      if (s.reading) return s;
      if (targetLang === "ja" && KANA_ONLY.test(form)) return { ...s, reading: toHira(form) };
      warnings.push(`missing_reading:${form}`);
      return s;
    });
    // 쉬운 단어엔 tip 없음
    const recommended = c?.recommended === true;
    const isEasy = !recommended && c?.is_easy === true;
    if (isEasy) senses = senses.map((s) => ({ ...s, tip: null }));

    // 문맥: context_id가 없으면 첫 문맥으로 (경고)
    let ctx = contexts.get(str(c?.context_id));
    if (!ctx && contexts.size) {
      warnings.push(`unknown_context_id:${str(c?.context_id) || "(empty)"}`);
      ctx = contexts.values().next().value;
    }

    seen.add(key);
    candidates.push({
      expression,
      base_form: optStr(c?.base_form),
      kind: KINDS.includes(str(c?.kind) as (typeof KINDS)[number]) ? str(c.kind) as CandidateOut["kind"] : null,
      pos: str(c?.pos) || "other",
      recommended,
      is_easy: isEasy,
      context_sentence: ctx?.text ?? null,
      context_translation: ctx?.translation ?? null,
      context_truncated: ctx?.is_truncated ?? false,
      senses,
    });
    if (candidates.length >= 8) break;
  }
  return { language: str(r?.language), source_text: str(r?.source_text), candidates, warnings };
}
