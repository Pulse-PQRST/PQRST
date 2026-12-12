// 뜻 매칭 보조 프롬프트 v1 (effort low) — schema.md §3 뜻 매칭 3단계
// 활용형 때문에 분석 전 n-gram 조회에서 못 찾았는데, 추출 후 norm_key가 기존 표현과 겹친 후보만 다시 확인한다.
import { nullable } from "../anthropic.ts";

export const PROMPT_VERSION = "match-v1";

export interface MatchItem {
  key: string; // `${candidateIndex}:${senseIndex}`
  expression: string;
  meaning: string;
  context: string;
  saved: { sense_id: string; meaning: string }[];
}

export const SYSTEM =
  `For each NEW item, decide whether its meaning is the same as one of the SAVED meanings of the same expression.
Return the matching sense_id, or null when it is a different meaning or you are unsure (a new meaning is safer than a wrong match).`;

export function buildUserText(items: MatchItem[]): string {
  return items.map((it) =>
    `NEW key=${it.key} | ${it.expression} | ${it.meaning} | context: ${it.context}\n` +
    it.saved.map((s) => `  SAVED sense_id=${s.sense_id} | ${s.meaning}`).join("\n")
  ).join("\n\n");
}

export const SCHEMA = {
  type: "object",
  properties: {
    matches: {
      type: "array",
      items: {
        type: "object",
        properties: { key: { type: "string" }, sense_id: nullable({ type: "string" }) },
        required: ["key", "sense_id"],
        additionalProperties: false,
      },
    },
  },
  required: ["matches"],
  additionalProperties: false,
};
