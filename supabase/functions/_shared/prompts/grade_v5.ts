// 채점 보조 프롬프트 v5 (effort low) — 규칙 채점으로 못 정한 빈칸, 그리고 작문
// 기준을 바꾸면 supabase/scripts/eval-grade.ts로 확인한다
// v5에서 바뀐 것: 빈칸은 번역에 보이는 시제도 보고, 높이는 대상이 틀리면 오답, 탁점도 철자로 본다. 작문이 오답인데 이유가 없으면 코드에서 채운다
// v4에서 바뀐 것: 문장을 통째로 저장한 표현은 작문에서 핵심 문형만 써도 '표현을 썼다'고 본다. 문장을 그대로 옮겨 적지 않으면
//   앱이 보여 주는 모범 답안도 오답이었다. 짧은 표현의 지시는 v3과 같다
// v3에서 바뀐 것: 맞게 쓴 문장은 고치지 않고 지적도 하지 않는다. "que tu m'aides는 que tu m'aides처럼 써야 해요" 같은 말이 나와서
//   잘한 점(good)과 고칠 점(problem)을 따로 받고, 고칠 것이 없으면 코드에서 고칠 점을 뺀다
// 정답/오답 2단계 ('거의 정답' 없음). 작문 피드백도 같은 호출에서 받는다 (feedback 함수 대신)
import { straightQuotes } from "../text.ts";
import { LANG_NAMES } from "./common.ts";

export const PROMPT_VERSION = "grade-v5";

export interface GradeInput {
  kind: "cloze" | "compose";
  targetLang: string;
  expression: string;
  meaning: string;
  prompt: string; // 빈칸 문장 또는 작문 지시
  /** 화면에 보여 준 번역. 저장한 문장 작문은 이 뜻이 되도록 쓰는 문제고, 빈칸은 문장 아래에 나온다 */
  translation?: string | null;
  modelAnswer: string | null;
  accepted: string[];
  answer: string;
}

/**
 * 문장을 통째로 저장한 것으로 볼 만큼 긴 표현. 관용구(have a lot on one's plate)는 보통 6낱말까지다.
 * 가타카나가 있고 히라가나가 없으면 긴 낱말이다 (コミュニケーション能力)
 */
export function isSentence(expression: string): boolean {
  if (/\p{sc=Katakana}/u.test(expression) && !/\p{sc=Hiragana}/u.test(expression)) return false;
  return expression.trim().split(/\s+/).length >= 7 ||
    (expression.match(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/gu) ?? []).length >= 10;
}

const wordFields = (i: GradeInput, lang: string) =>
  `"found": the part of ANSWER where the learner used "${i.expression}", in any inflection or script, mistakes included (empty if it is not there).
"uses_expression": is the answer a ${lang} sentence that contains "${i.expression}" itself, in any inflection or script (kana for kanji)? False for a synonym, for the expression alone, and for a sentence in another language.
"right_meaning": is the expression used with the meaning above, in a way it can really be used? False if it means something else here or describes something it cannot describe ("I am urgent"). A slightly unusual combination that is still clear is true ("a layover flight").`;

/** 문장을 통째로 저장한 표현. 새 문장에 그대로 넣을 수 없으니 핵심 문형을 썼는지 본다 */
const sentenceFields = (lang: string) =>
  `The target is a whole sentence the learner saved. Nobody can put it word for word into a new sentence, so look for a KEY PART of it: a grammar pattern or a phrase of two or more words, such as the one MODEL ANSWER takes from it. For the target "It is too cold to go outside", "This bag is too heavy to carry" is built on a KEY PART (too ... to ...). If the target is a proverb, a fixed idiom or a set phrase said as a whole (よろしくお願いします, お手数をおかけします), the KEY PART is all of it, in any inflection or politeness level.
"found": the KEY PART as the learner used it, mistakes included (empty if there is none).
"uses_expression": is the answer a ${lang} sentence built on a KEY PART? One is enough, and other people, things, verbs, times and situations are expected. False if it only shares the topic or single common words (a noun, "I", "go"), says it another way without a KEY PART, or is in another language.
"right_meaning": is the KEY PART used correctly, with the sense it has in the target sentence? The rest of the answer is expected to say something different. Never mention in "problem" what was left out of the target sentence, and never ask for the whole sentence.`;

export function buildSystem(i: GradeInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  if (i.kind === "cloze") {
    return `You grade a ${lang} fill-in-the-blank answer from a Korean learner practicing "${i.expression}" (${i.meaning}).
Fill in the fields in this order:
"sentence": copy FILLED letter by letter, with its mistakes.
"grammatical": is that sentence grammatical? Check the form of the answer against the words you can see: subject, number, time words, prepositions, auxiliaries. An infinitive where a conjugated verb is needed, or a form that does not agree with a visible subject, is false. If neither the sentence nor TRANSLATION shows the subject or the time, every form that could fit is true: a headline or fragment such as "___ on coffee" accepts run, runs and ran. Plain or polite does not matter. Ask whether a native speaker would write it, not whether it matches the target.
"same_meaning": translate the sentence into Korean with the answer in it. Does it still say the same (what happens, who does it to whom, and when) as with the target expression${
      i.translation ? " (TRANSLATION)" : ""
    }? Another inflection, another script (kana for kanji) or a different expression that leaves the message unchanged is true ("postpone" and "delay" for "put off"); small differences in nuance or formality do not matter. A word that changes what happens, when, or who does it (an honorific or humble verb for the wrong person too), is only related or broader, or does not combine naturally with the words around the blank is false.
"misspelled": true if the answer has a spelling mistake, a wrong or missing dakuten included. Missing accent marks, capitalization, spacing, punctuation and writing kana for kanji are not mistakes.
"same_expression": true if the answer is the target expression in any form or script, false if it is a different expression.
"correct_answer": the target expression in the form that fits the blank.
"feedback": if the answer is wrong, one short Korean sentence in 해요체 that says why (else empty). Never say it is wrong just because another expression was expected.`;
  }
  return `You grade one ${lang} sentence written by a Korean learner practicing "${i.expression}" (${i.meaning}). The goal is to use the expression in a real sentence, not to write perfectly.
Fill in the fields in this order:
${isSentence(i.expression) ? sentenceFields(lang) : wordFields(i, lang)}${
    i.translation ? "" : " Whether it fits TASK does not matter."
  }
"understandable": would a native speaker understand the sentence without guessing? Mistakes in the rest of the sentence are fine: articles (a urgent call), tense, agreement, comparatives (more cheap), prepositions, spelling, accents, kana for kanji, a plain, blunt or informal tone, a detail left unsaid. False only when the sentence falls apart.${
    i.translation
      ? `\n"same_message": could it be about the same event as MEANING TO EXPRESS? Different wording, a simpler sentence and missing details are true; only a sentence about something else is false.`
      : `\nTASK only suggests a situation. A sentence about a different situation is just as good.`
  }
"corrected": the learner's sentence with every mistake fixed. Check verb agreement (Me gustan los perros), verb forms, articles, prepositions and particles, spelling. Leave what is already right as the learner wrote it: another correct word order ("shrugged the backlash off"), other words, a casual tone. The same as ANSWER if nothing is wrong.
"good": one short Korean sentence in 해요체: what was good.
"problem": one or two short Korean sentences in 해요체: the main problem. The reason must match "corrected". Empty if there is nothing to fix.
Write "good" and "problem" in Korean, never in ${lang}; quote only the ${lang} words you talk about.`;
}

export function buildUserText(i: GradeInput): string {
  if (i.kind === "cloze") {
    const filled = i.prompt.replace("___", () => i.answer);
    return `SENTENCE: ${i.prompt}\nACCEPTED: ${i.accepted.join(" | ")}\nANSWER: ${i.answer}\nFILLED: ${filled}${
      i.translation ? `\nTRANSLATION: ${i.translation}` : ""
    }`;
  }
  const task = i.translation ? `MEANING TO EXPRESS: ${i.translation}` : `TASK: ${i.prompt}`;
  return `${task}\nMODEL ANSWER: ${i.modelAnswer ?? ""}\nANSWER: ${i.answer}`;
}

const bool = { type: "boolean" };
const str = { type: "string" };
const schemaOf = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

/** 결론만 물으면 한쪽만 보고 답해서, 문장을 먼저 쓰게 하고 항목마다 묻는다. 정답 여부는 isCorrect가 정한다 */
export const CLOZE_SCHEMA = schemaOf({
  sentence: str,
  grammatical: bool,
  same_meaning: bool,
  misspelled: bool,
  same_expression: bool,
  correct_answer: str,
  feedback: str,
});

export function composeSchema(i: Pick<GradeInput, "translation">) {
  return schemaOf({
    found: str,
    uses_expression: bool,
    right_meaning: bool,
    understandable: bool,
    ...(i.translation && { same_message: bool }),
    // 고친 문장을 먼저 쓰게 한다. 설명부터 쓰면 '여성 명사라 le' 같은 반대 이유를 댄다
    corrected: str,
    good: str,
    problem: str,
  });
}

/** 문장부호·대소문자 말고 같은 문장인지 */
const plain = (s: unknown) =>
  straightQuotes(String(s ?? "").normalize("NFC")).toLowerCase().replace(/[.,!?。！？、，…"]/g, "").replace(/\s+/g, " ")
    .trim();

/** 작문이 오답인 까닭. 문장에 고칠 곳이 없으면 AI가 problem을 비워서 칭찬만 보였다 */
function composeReason(j: Record<string, unknown>, i: Pick<GradeInput, "expression" | "meaning">): string {
  if (j.uses_expression !== true) {
    return isSentence(i.expression)
      ? "저장한 문장의 핵심 표현을 쓰지 않았어요."
      : `'${i.expression}' 표현을 쓰지 않았어요.`;
  }
  if (j.right_meaning !== true) return `여기서는 '${i.meaning}'의 뜻으로 쓰이지 않았어요.`;
  if (j.understandable !== true) return "무슨 뜻인지 알기 어려운 문장이에요.";
  return j.same_message === false ? "보여 준 뜻과 다른 내용이에요." : "";
}

/** 작문 설명. 맞게 썼고 고친 것도 없으면 잘한 점만 — 그래도 '고칠 점'을 지어내는 일이 있어서 뺀다 */
export function composeFeedback(
  j: Record<string, unknown> | null,
  answer: string,
  i: Pick<GradeInput, "expression" | "meaning">,
): string {
  const text = (v: unknown) => typeof v === "string" ? v.trim() : "";
  if (!j) return "";
  const ok = isCorrect("compose", j);
  const clean = ok && plain(j.corrected || answer) === plain(answer);
  const problem = clean ? "" : text(j.problem) || (ok ? "" : composeReason(j, i));
  return [text(j.good), problem].filter(Boolean).join(" ");
}

/** 항목별 답 → 정답 여부 */
export function isCorrect(kind: GradeInput["kind"], j: Record<string, unknown> | null): boolean {
  if (!j) return false;
  return kind === "cloze"
    ? j.grammatical === true && j.same_meaning === true && j.misspelled === false
    : j.uses_expression === true && j.right_meaning === true && j.understandable === true && j.same_message !== false;
}
