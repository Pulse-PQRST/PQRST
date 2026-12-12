// 추출 프롬프트 v1 — analyze가 Haiku 5.5(effort high)를 1번 호출할 때 쓴다 (plan.md §3)
// 프롬프트를 바꾸면 버전을 올리고 새 파일로 (captures.prompt_version에 남음, schema.md D8)
import { nullable } from "../anthropic.ts";

export const PROMPT_VERSION = "extract-v1";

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

export function buildSystem(i: ExtractInput): string {
  const target = LANG_NAMES[i.targetLang] ?? i.targetLang;
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  return `You help a ${native}-speaking learner of ${target} (CEFR ${i.level}) save expressions they met while reading or watching something.
From the input, pick the expressions worth learning and explain them in ${native}.

Rules
- Work only on ${target} text. If the input has no ${target} text, return an empty candidates list.
- Candidates: 1 to 8 items, in the order they appear. Prefer multi-word expressions (idioms, phrasal verbs, collocations) over their single words when the phrase carries the meaning; do not list both the phrase and its parts unless each is useful alone.
- "expression": exactly as written in the input (keep accents and case of the source, but no surrounding punctuation).
- "base_form": the dictionary form (infinitive, singular, reflexive verb with "se", etc.). null if the same as "expression".
- "pos": one of noun, verb, adjective, adverb, phrase, idiom, other.
- "cefr_level": your estimate of the expression's level.
- "article": only for nouns in languages with grammatical gender (for example "el", "la", "der", "le"); otherwise null.
- "recommended": true if the learner at ${i.level} probably does not know it yet and it is worth saving.
- "is_easy": true if it is clearly below ${i.level} (the app folds these away). recommended and is_easy are never both true.
- "context_sentence": the sentence from the input where the expression is used, copied as written.
- "senses": 1 to 3 meanings in ${native}, short like a dictionary gloss (no full sentences). The meaning used in this input comes first with "in_context": true; at most one sense has in_context true. Add other common meanings only if a learner would confuse them, with in_context false.
- "matched_sense_id": the learner already saved some meanings (listed under SAVED MEANINGS). If a sense is the same meaning as a saved one for the same expression (any inflected form), put that sense_id. If you are unsure, use null — a new meaning is safer than a wrong match.
- For the in_context sense only, also write two practice items; for other senses set them to null:
  - "cloze": a NEW natural ${target} sentence (not the input sentence) using the expression, with the expression replaced by "___". "answer" is the exact text for the blank, "accepted_answers" lists other fillings that are also correct there (no need for accent-less spellings; grading ignores accents), "translation" is the ${native} translation of the full sentence.
  - "compose": "prompt" is a short ${native} instruction describing a situation where the learner should write one ${target} sentence using the expression; "model_answer" is a good ${target} answer.
- Keep sentences short and at about the learner's level.${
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

const practice = {
  cloze: nullable({
    type: "object",
    properties: {
      sentence: { type: "string" },
      answer: { type: "string" },
      accepted_answers: { type: "array", items: { type: "string" } },
      translation: { type: "string" },
    },
    required: ["sentence", "answer", "accepted_answers", "translation"],
    additionalProperties: false,
  }),
  compose: nullable({
    type: "object",
    properties: { prompt: { type: "string" }, model_answer: { type: "string" } },
    required: ["prompt", "model_answer"],
    additionalProperties: false,
  }),
};

export const SCHEMA = {
  type: "object",
  properties: {
    source_text: { type: "string" },
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          expression: { type: "string" },
          base_form: nullable({ type: "string" }),
          pos: { type: "string", enum: ["noun", "verb", "adjective", "adverb", "phrase", "idiom", "other"] },
          cefr_level: { type: "string", enum: ["A1", "A2", "B1", "B2", "C1", "C2"] },
          article: nullable({ type: "string" }),
          recommended: { type: "boolean" },
          is_easy: { type: "boolean" },
          context_sentence: { type: "string" },
          senses: {
            type: "array",
            items: {
              type: "object",
              properties: {
                meaning: { type: "string" },
                in_context: { type: "boolean" },
                matched_sense_id: nullable({ type: "string" }),
                ...practice,
              },
              required: ["meaning", "in_context", "matched_sense_id", "cloze", "compose"],
              additionalProperties: false,
            },
          },
        },
        required: [
          "expression",
          "base_form",
          "pos",
          "cefr_level",
          "article",
          "recommended",
          "is_easy",
          "context_sentence",
          "senses",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["source_text", "candidates"],
  additionalProperties: false,
};

// ---------------------------------------------------------------------------
// 출력 검사 — 스키마를 지켜도 내용 규칙(개수, in_context 1개, 아는 sense_id만)은 코드로 한 번 더
// ---------------------------------------------------------------------------
export interface Practice {
  cloze: { sentence: string; answer: string; accepted_answers: string[]; translation: string } | null;
  compose: { prompt: string; model_answer: string } | null;
}

export interface SenseOut extends Practice {
  meaning: string;
  in_context: boolean;
  matched_sense_id: string | null;
}

export interface CandidateOut {
  expression: string;
  base_form: string | null;
  pos: string;
  cefr_level: string | null;
  article: string | null;
  recommended: boolean;
  is_easy: boolean;
  context_sentence: string;
  senses: SenseOut[];
}

export interface ExtractOutput {
  source_text: string;
  candidates: CandidateOut[];
}

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const optStr = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function cleanPractice(v: unknown): Practice {
  // deno-lint-ignore no-explicit-any
  const s = v as any;
  const c = s?.cloze;
  const cloze = c && str(c.sentence).includes("___") && str(c.answer)
    ? {
      sentence: str(c.sentence),
      answer: str(c.answer),
      accepted_answers: Array.isArray(c.accepted_answers) ? c.accepted_answers.map(str).filter(Boolean) : [],
      translation: str(c.translation),
    }
    : null;
  const p = s?.compose;
  const compose = p && str(p.prompt) && str(p.model_answer)
    ? { prompt: str(p.prompt), model_answer: str(p.model_answer) }
    : null;
  return { cloze, compose };
}

/** knownSenseIds에 없는 matched_sense_id는 null로 (환각 방지) */
export function cleanOutput(raw: unknown, knownSenseIds: Set<string>): ExtractOutput {
  // deno-lint-ignore no-explicit-any
  const r = raw as any;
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
        in_context: s?.in_context === true,
        matched_sense_id: optStr(s?.matched_sense_id) && knownSenseIds.has(str(s.matched_sense_id))
          ? str(s.matched_sense_id)
          : null,
        ...cleanPractice(s),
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

    const recommended = c?.recommended === true;
    seen.add(key);
    candidates.push({
      expression,
      base_form: optStr(c?.base_form),
      pos: str(c?.pos) || "other",
      cefr_level: LEVELS.includes(str(c?.cefr_level)) ? str(c.cefr_level) : null,
      article: optStr(c?.article),
      recommended,
      is_easy: !recommended && c?.is_easy === true,
      context_sentence: str(c?.context_sentence),
      senses,
    });
    if (candidates.length >= 8) break;
  }
  return { source_text: str(r?.source_text), candidates };
}
