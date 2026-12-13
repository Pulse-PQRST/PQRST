// 저장 뒤 첫 AI 문제 v1 (effort low) — plan.md §12-G #28 ①
//   그 저장에서 새로 생긴 뜻을 모아 Haiku 1회: 뜻마다 AI 예문 빈칸(c)·작문(e) 하나씩 + 플래시카드 앞면 예문 1개
//   (next_item_v1을 여러 뜻용으로. 다음 문제는 계속 next_item_v1이 만든다)
import { LANG_NAMES } from "./extract_v1.ts";

export const PROMPT_VERSION = "quiz-items-v1";

export interface QuizItemsSense {
  key: string; // "s0", "s1", …
  expression: string;
  meaning: string;
  reading: string | null;
  context: string | null; // 저장한 문장 (예문이 겹치지 않게)
}

export interface QuizItemsInput {
  targetLang: string;
  nativeLang: string;
  level: string;
  senses: QuizItemsSense[];
}

export function buildSystem(i: QuizItemsInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  return `You write practice items for a ${native}-speaking learner of ${lang} (CEFR ${i.level}).
For every listed expression meaning (by "key"), write:
- "example": one short natural ${lang} sentence using the expression in that meaning, different from the saved sentence, with its ${native} "translation".
- "cloze": a NEW natural ${lang} sentence using the expression in that meaning, with the expression replaced by "___". "answer" is the exact text for the blank, "accepted_answers" lists other fillings that are also correct there (no need for accent-less spellings; grading ignores accents), "translation" is the ${native} translation of the full sentence.
- "compose": "prompt" is a short ${native} instruction describing an everyday situation where the learner should write one ${lang} sentence using the expression; "model_answer" is a good ${lang} answer.
Keep sentences short and at about the learner's level. Use a different sentence for example, cloze and model_answer.`;
}

export function buildUserText(i: QuizItemsInput): string {
  return `MEANINGS\n${
    i.senses.map((s) =>
      `- key=${s.key} | ${s.expression}${s.reading ? ` (${s.reading})` : ""} | ${s.meaning}${
        s.context ? ` | saved sentence: ${s.context}` : ""
      }`
    ).join("\n")
  }`;
}

export const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          example: {
            type: "object",
            properties: { sentence: { type: "string" }, translation: { type: "string" } },
            required: ["sentence", "translation"],
            additionalProperties: false,
          },
          cloze: {
            type: "object",
            properties: {
              sentence: { type: "string" },
              answer: { type: "string" },
              accepted_answers: { type: "array", items: { type: "string" } },
              translation: { type: "string" },
            },
            required: ["sentence", "answer", "accepted_answers", "translation"],
            additionalProperties: false,
          },
          compose: {
            type: "object",
            properties: { prompt: { type: "string" }, model_answer: { type: "string" } },
            required: ["prompt", "model_answer"],
            additionalProperties: false,
          },
        },
        required: ["key", "example", "cloze", "compose"],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

export interface QuizItemsOut {
  key: string;
  example: { sentence: string; translation: string } | null;
  cloze: { sentence: string; answer: string; accepted_answers: string[]; translation: string } | null;
  compose: { prompt: string; model_answer: string } | null;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** 아는 key만, 빈칸 없는 cloze·빈 compose는 버림 */
export function cleanOutput(raw: unknown, keys: Set<string>): QuizItemsOut[] {
  // deno-lint-ignore no-explicit-any
  const r = raw as any;
  const out: QuizItemsOut[] = [];
  const seen = new Set<string>();
  for (const it of Array.isArray(r?.items) ? r.items : []) {
    const key = str(it?.key);
    if (!keys.has(key) || seen.has(key)) continue;
    seen.add(key);
    const e = it?.example;
    const c = it?.cloze;
    const p = it?.compose;
    out.push({
      key,
      example: str(e?.sentence) ? { sentence: str(e.sentence), translation: str(e?.translation) } : null,
      cloze: str(c?.sentence).includes("___") && str(c?.answer)
        ? {
          sentence: str(c.sentence),
          answer: str(c.answer),
          accepted_answers: Array.isArray(c?.accepted_answers) ? c.accepted_answers.map(str).filter(Boolean) : [],
          translation: str(c?.translation),
        }
        : null,
      compose: str(p?.prompt) && str(p?.model_answer)
        ? { prompt: str(p.prompt), model_answer: str(p.model_answer) }
        : null,
    });
  }
  return out;
}
