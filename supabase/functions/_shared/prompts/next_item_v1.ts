// 다음 AI 문제 생성 v1 (effort low) — AI 예문 빈칸·작문(c·e)을 풀고 나면 같은 유형 다음 문제를 미리 만든다 (plan.md §3.2 1안)
import { LANG_NAMES } from "./extract_v1.ts";

export const PROMPT_VERSION = "next-item-v1";

export interface NextItemInput {
  type: "cloze_ai" | "compose_ai";
  targetLang: string;
  level: string;
  expression: string;
  meaning: string;
  previous: string[]; // 이미 낸 문장들 (겹치지 않게)
}

export function buildSystem(i: NextItemInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  return i.type === "cloze_ai"
    ? `Write one new natural ${lang} sentence for a Korean learner (CEFR ${i.level}) that uses "${i.expression}" meaning "${i.meaning}", different from the previous ones. Replace the expression with "___".
"answer": the exact text for the blank, "accepted_answers": other correct fillings, "translation": Korean translation of the full sentence.`
    : `Write one short Korean instruction describing a new everyday situation in which a learner (CEFR ${i.level}) should write one ${lang} sentence using "${i.expression}" meaning "${i.meaning}", different from the previous ones. "model_answer": a good ${lang} answer.`;
}

export function buildUserText(i: NextItemInput): string {
  return `PREVIOUS:\n${i.previous.map((p) => `- ${p}`).join("\n") || "(none)"}`;
}

export const CLOZE_SCHEMA = {
  type: "object",
  properties: {
    sentence: { type: "string" },
    answer: { type: "string" },
    accepted_answers: { type: "array", items: { type: "string" } },
    translation: { type: "string" },
  },
  required: ["sentence", "answer", "accepted_answers", "translation"],
  additionalProperties: false,
};

export const COMPOSE_SCHEMA = {
  type: "object",
  properties: { prompt: { type: "string" }, model_answer: { type: "string" } },
  required: ["prompt", "model_answer"],
  additionalProperties: false,
};
