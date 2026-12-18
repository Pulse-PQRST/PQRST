// 추출 프롬프트 v3 — analyze가 1번 호출할 때 쓴다 (12/17, 4차 피드백)
//   v2와 다른 점 (이 두 가지만 — 추출 품질 개선(questions.md '추출 품질')은 팀원 담당으로 따로)
//     - 언어 자동 인식: 지금 고른 학습 언어와 관계없이 입력의 언어(en·es·ja·zh)를 알아내서 그 언어로 추출.
//       학습자 레벨은 언어마다 줌. 지원하지 않는 언어면 language = "other" + 빈 목록
//     - 첫 글자 소문자: 문장 첫머리라서 대문자인 표현은 소문자로 (고유명사·I·약어처럼 꼭 대문자인 것은 그대로).
//       후보마다 proper_noun을 받아 코드(lowerInitial)가 한 번 더 맞춘다
// 프롬프트를 바꾸면 버전을 올리고 새 파일로 (captures.prompt_version·llm_calls.prompt_version에 남음)
import { nullable } from "../anthropic.ts";
import { LANG_NAMES } from "./extract_v1.ts";

export const PROMPT_VERSION = "extract-v3";

/** 앱이 지원하는 학습 언어 — 이 밖의 언어는 "other" */
export const SUPPORTED_LANGS = ["en", "es", "ja", "zh"] as const;

export interface ExistingSense {
  sense_id: string;
  lang: string;
  expression: string;
  meaning: string;
}

export interface ExtractInput {
  /** 지금 고른 학습 언어 — 여러 언어가 섞였을 때만 우선 */
  targetLang: string;
  nativeLang: string;
  /** 학습 언어별 레벨 (user_languages). 없는 언어는 A1로 본다 */
  levels: Record<string, string>;
  text: string | null; // 이미지면 null
  hasImage: boolean;
  existing: ExistingSense[];
}

/** 언어별 grammar 키 안내 — 언어를 모델이 정하므로 모두 적는다 */
const GRAMMAR_RULE = `"grammar" (other keys null):
      - Spanish nouns: "gender" ("m", "f" or "n"), "article" (the definite article, el/la) and "plural". A noun can have a different gender per meaning (el capital / la capital) — give it per sense.
      - Japanese: verbs "verb_class" ("godan", "ichidan" or "irregular"); adjectives "adj_class" ("i" or "na").
      - Chinese nouns: "measure_word" (the usual classifier, e.g. 个, 本).
      - English: all keys null.`;

export function buildSystem(i: ExtractInput): string {
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  const studied = Object.entries(i.levels).map(([l, lv]) => `${LANG_NAMES[l] ?? l} (${l}) at CEFR ${lv}`).join(", ") ||
    "nothing yet";
  const current = LANG_NAMES[i.targetLang] ?? i.targetLang;
  return `You help a ${native}-speaking language learner save expressions they met while reading or watching something.
The learner studies: ${studied}. From the input, pick the expressions worth learning and explain them in ${native}.

Rules
- First detect the language of the foreign-language text in the input. Supported languages: English (en), Spanish (es), Japanese (ja), Chinese (zh).
  - Use the supported language the text is written in, whether or not the learner studies it. Ignore ${native} text around it.
  - If several supported languages appear, use the one the learner studies (prefer ${current}), otherwise the one with the most text.
  - "language": that code. If there is no text in a supported language, "language" is "other" and the lists are empty.
- The learner's level for that language is the level listed above; if they do not study it yet, treat them as A1. "recommended", "is_easy" and "cefr" use that level.
- "contexts": each sentence of the input that contains a candidate, once, in order, with ids "c1", "c2", …
  - "text": the sentence copied as written. "translation": its ${native} translation.
  - "is_truncated": true if the sentence is cut off (for example at the edge of a screenshot), otherwise false.
- "candidates": 1 to 8 items, in the order they appear. Prefer multi-word expressions (idioms, phrasal verbs, collocations) over their single words when the phrase carries the meaning; do not list both the phrase and its parts unless each is useful alone.
  - "context_id": the id of the sentence where it is used.
  - "expression": as written in the input (keep accents, no surrounding punctuation), but write the first letter in lower case when it is capitalized only because it starts a sentence, a title or a line. Keep capitals that are always required: proper nouns, the English pronoun "I", acronyms.
  - "proper_noun": true only for names of people, places, brands, titles and acronyms that must keep their capital letters.
  - "base_form": the dictionary form (infinitive, singular, reflexive verb with "se", 食べる for 食べた, etc.), lower case unless capitals are required. null if the same as "expression".
  - "kind": "word", "phrase" (collocation, phrasal verb) or "idiom" (meaning not from its parts).
  - "pos": one of noun, verb, adjective, adverb, phrase, idiom, other.
  - "recommended": true if the learner probably does not know it yet and it is worth saving.
  - "is_easy": true if it is clearly below the learner's level (the app folds these away). recommended and is_easy are never both true.
  - "senses": 1 to 3 meanings. The meaning used in this input comes first with "in_context": true; at most one sense has in_context true. Add other common meanings only if a learner would confuse them, with in_context false.
    - "meaning": in ${native}, short like a dictionary gloss (no full sentences).
    - "reading": Japanese — the reading in hiragana for this meaning (always, even for kana-only words; 上手: じょうず / うわて). Chinese — Hanyu Pinyin with tone marks, syllables separated by spaces (always; 行: xíng / háng). Other languages — null.
    - "cefr": your estimate of the level of the expression in this meaning (the same word can be A1 in one meaning and B1 in another). Use CEFR for every language.
    - ${GRAMMAR_RULE}
    - "tip": one short ${native} note that helps remember or use it (a collocation, a false friend, a nuance), or null if not needed — always null for easy words.
    - "matched_sense_id": the learner already saved some meanings (listed under SAVED MEANINGS with their language). If a sense is the same meaning as a saved one for the same expression in the same language (any inflected form), put that sense_id. If you are unsure, use null — a new meaning is safer than a wrong match.${
    i.hasImage
      ? `
- The input is a screenshot. If part of it is circled, highlighted or marked up, use only that part. Otherwise use the largest block of foreign-language text. Put the text you used in "source_text".`
      : `
- "source_text": copy the input text.`
  }`;
}

export function buildUserText(i: ExtractInput): string {
  const saved = i.existing.length
    ? i.existing.map((e) => `- sense_id=${e.sense_id} | ${e.lang} | ${e.expression} | ${e.meaning}`).join("\n")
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
          proper_noun: { type: "boolean" },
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
        required: [
          "context_id",
          "expression",
          "proper_noun",
          "base_form",
          "kind",
          "pos",
          "recommended",
          "is_easy",
          "senses",
        ],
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

/**
 * 문장 첫머리라서 대문자인 첫 글자를 소문자로 (Ostensibly → ostensibly).
 * 그대로 두는 것: 고유명사(proper_noun), 약어(둘째 글자도 대문자), 영어 대명사 I(I, I'm, I'd …), 대소문자가 없는 글자
 */
export function lowerInitial(s: string, lang: string, properNoun: boolean): string {
  if (properNoun || !s) return s;
  // 앞의 문장부호(¿ ¡ " ' ( 등)는 건너뛰고 첫 글자를 봄 — ¿Qué tal → ¿qué tal
  const lead = s.match(/^[^\p{L}\p{N}]*/u)?.[0] ?? "";
  const rest = s.slice(lead.length);
  const [first = "", second = ""] = [...rest];
  if (!first || first === first.toLowerCase()) return s;
  if (second && second !== second.toLowerCase() && second === second.toUpperCase()) return s; // 약어 (NASA, TV)
  if (lang === "en" && /^I(?=$|[\s'’])/u.test(rest)) return s;
  return lead + first.toLowerCase() + rest.slice(first.length);
}

/**
 * knownSenseIds: 기존 뜻 id → 그 언어. 알아낸 언어의 것이 아닌 matched_sense_id는 null로 (환각·다른 언어 방지)
 * fallbackLang: 모델이 언어를 안 줬을 때 (지금 학습 언어)
 */
export function cleanOutput(raw: unknown, knownSenseIds: Map<string, string>, fallbackLang: string): ExtractOutput {
  // deno-lint-ignore no-explicit-any
  const r = raw as any;
  const warnings: string[] = [];
  const said = str(r?.language).toLowerCase();
  const language = (SUPPORTED_LANGS as readonly string[]).includes(said)
    ? said
    : said === "other"
    ? "other"
    : fallbackLang;
  if (language !== said) warnings.push(`language_fallback:${said || "(empty)"}`);
  const targetLang = language;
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
  for (const c of language === "other" ? [] : Array.isArray(r?.candidates) ? r.candidates : []) {
    const proper = c?.proper_noun === true;
    const expression = lowerInitial(str(c?.expression), targetLang, proper);
    if (!expression) continue;
    const lowerBase = optStr(c?.base_form) ? lowerInitial(str(c.base_form), targetLang, proper) : null;
    const baseForm = lowerBase && lowerBase !== expression ? lowerBase : null;
    const key = (baseForm ?? expression).toLowerCase();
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
        matched_sense_id: optStr(s?.matched_sense_id) && knownSenseIds.get(str(s.matched_sense_id)) === targetLang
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
    const form = baseForm ?? expression;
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
      base_form: baseForm,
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
  return { language, source_text: str(r?.source_text), candidates, warnings };
}
