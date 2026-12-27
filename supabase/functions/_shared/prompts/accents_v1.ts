// 빈칸 답에 빠진 악센트 채우기 (effort low) — 악센트가 빠진 답도 정답인데(plan.md F6), 채점 프롬프트에 맡기면 오답이라고 할 때가 있다.
// 채점 앞에 따로 부른다. 채점 프롬프트에 같이 물으면 다른 답의 판정까지 흔들렸다
import { LANG_NAMES } from "./common.ts";

export const PROMPT_VERSION = "accents-v1";

/** 악센트를 빼고 쓰기 쉬운 언어 */
export const ACCENT_LANGS = ["es", "fr"];

export function buildSystem(lang: string): string {
  return `A learner typed ANSWER into the blank of a ${LANG_NAMES[lang] ?? lang} sentence, perhaps without accent marks.
"accented": ANSWER with the missing accent marks added, as the sentence needs them (habia → había, extrano → extraño, "Elle a mange" → mangé). Change nothing else, even if a word is wrong or misspelled. If no accent is missing, copy ANSWER.`;
}

export const buildUserText = (sentence: string, answer: string) =>
  `SENTENCE: ${sentence}\nANSWER: ${answer}\nFILLED: ${sentence.replace("___", () => answer)}`;

export const SCHEMA = {
  type: "object",
  properties: { accented: { type: "string" } },
  required: ["accented"],
  additionalProperties: false,
};
