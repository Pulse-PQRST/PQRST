// 다음 작문 문제 생성 v1 (effort low) — AI 작문(e)을 풀고 나면 다음 문제를 미리 만든다
//   새 문장 빈칸(c)은 quiz_items_v2가 5개씩 만든다
import { LANG_NAMES } from "./common.ts";

export const PROMPT_VERSION = "next-item-v1";

export interface NextItemInput {
  targetLang: string;
  level: string;
  expression: string;
  meaning: string;
  previous: string[]; // 이미 낸 문제들 (겹치지 않게)
}

export function buildSystem(i: NextItemInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  return `Write one short Korean instruction describing a new everyday situation in which a learner (CEFR ${i.level}) should write one ${lang} sentence using "${i.expression}" meaning "${i.meaning}", different from the previous ones. "model_answer": a good ${lang} answer.`;
}

export function buildUserText(i: NextItemInput): string {
  return `PREVIOUS:\n${i.previous.map((p) => `- ${p}`).join("\n") || "(none)"}`;
}

export const SCHEMA = {
  type: "object",
  properties: { prompt: { type: "string" }, model_answer: { type: "string" } },
  required: ["prompt", "model_answer"],
  additionalProperties: false,
};
