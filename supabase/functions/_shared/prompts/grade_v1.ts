// 채점 보조 프롬프트 v1 (effort low) — 규칙 채점으로 못 정한 빈칸, 그리고 작문 (plan.md §3.2 grade)
// 정답/오답 2단계 ('거의 정답' 없음). 작문 피드백도 같은 호출에서 받는다 (feedback 함수 대신)
import { LANG_NAMES } from "./extract_v1.ts";

export const PROMPT_VERSION = "grade-v1";

export interface GradeInput {
  kind: "cloze" | "compose";
  targetLang: string;
  expression: string;
  meaning: string;
  prompt: string; // 빈칸 문장 또는 작문 지시
  modelAnswer: string | null;
  accepted: string[];
  answer: string;
}

export function buildSystem(i: GradeInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  if (i.kind === "cloze") {
    return `You grade a ${lang} fill-in-the-blank answer from a Korean learner practicing "${i.expression}" (${i.meaning}).
Mark it correct only if the answer fits the blank grammatically and keeps the meaning of the target expression (another correct inflection is fine). Ignore accents, capitalization and spacing.
"correct_answer": the best filling. "feedback": one short Korean sentence, only if incorrect (else empty).`;
  }
  return `You grade one ${lang} sentence written by a Korean learner practicing "${i.expression}" (${i.meaning}).
Mark it correct if it uses the expression with this meaning and the sentence is understandable and mostly grammatical. Small spelling or accent slips are fine; wrong meaning or missing expression is incorrect.
"feedback": one or two short Korean sentences (what was good, or the main problem). "corrected": the learner's sentence with errors fixed (same as the answer if nothing to fix).`;
}

export function buildUserText(i: GradeInput): string {
  return i.kind === "cloze"
    ? `SENTENCE: ${i.prompt}\nACCEPTED: ${i.accepted.join(" | ")}\nANSWER: ${i.answer}`
    : `TASK: ${i.prompt}\nMODEL ANSWER: ${i.modelAnswer ?? ""}\nANSWER: ${i.answer}`;
}

export const CLOZE_SCHEMA = {
  type: "object",
  properties: {
    correct: { type: "boolean" },
    correct_answer: { type: "string" },
    feedback: { type: "string" },
  },
  required: ["correct", "correct_answer", "feedback"],
  additionalProperties: false,
};

export const COMPOSE_SCHEMA = {
  type: "object",
  properties: {
    correct: { type: "boolean" },
    feedback: { type: "string" },
    corrected: { type: "string" },
  },
  required: ["correct", "feedback", "corrected"],
  additionalProperties: false,
};
