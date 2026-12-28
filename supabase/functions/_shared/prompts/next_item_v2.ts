// 다음 작문 문제 생성 v2 (effort low) — AI 작문(e)을 풀고 나면 다음 문제를 미리 만든다
//   새 문장 빈칸(c)은 quiz_items_v10가 5개씩 만든다
//   v2에서 바뀐 것: 상황만 쓴다 (quiz_items_v10의 작문과 같다)
import { LANG_NAMES } from "./common.ts";

export const PROMPT_VERSION = "next-item-v2";

export interface NextItemInput {
  targetLang: string;
  level: string;
  expression: string;
  meaning: string;
  previous: string[]; // 이미 낸 문제들 (겹치지 않게)
}

export function buildSystem(i: NextItemInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  return `"prompt": one short Korean sentence that only describes a new everyday situation in which a learner of ${lang} (CEFR ${i.level}) would naturally say "${i.expression}" meaning "${i.meaning}", different from the previous ones (like "기차 안에서 직원에게 도착 시간을 묻는 상황입니다."). Never write the expression in it, say which word to use or tell the learner to write; the app shows those separately. "model_answer": one good ${lang} sentence for that situation, using the expression.`;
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
