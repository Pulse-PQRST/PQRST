// 뜻마다 새 문장 문제 v6 (effort low)
//   Haiku 1회에 뜻 여러 개: 뜻마다 새 문장 빈칸(c) count개 + (필요하면) 작문(e) 1개
//   v1은 빈칸을 1개만 만들어 같은 문장이 계속 나왔다. 플래시카드 앞면 예문은 첫 문장을 그대로 쓴다
//   v3에서 바뀐 것: 일본어는 새 문장과 저장한 문장의 요미가나도 같이 받는다. 호출 수는 그대로다. 다른 언어는 v2와 같다
//   v4에서 바뀐 것: 작문 지시문은 상황만 쓴다. 써야 할 표현은 앱이 힌트로, 뜻은 따로 보여 준다
//   v5에서 바뀐 것: 번역에서 정답에 해당하는 말을 **로 표시하게 한다(새 문장과 저장한 문장). 앱이 굵게 보여 준다
//   v6에서 바뀐 것: 아직 태그가 없는 새 표현은 기본 태그(주제 하나와 슬랭)도 같이 고르게 한다. 애매하면 비운다
import { annotate, type FuriganaPart } from "../furigana.ts";
import { type Mark, marksFor, parseMarks } from "../marks.ts";
import { LANG_NAMES } from "./common.ts";

export const PROMPT_VERSION = "quiz-items-v6";

export interface QuizItemsSense {
  key: string; // "s0", "s1", …
  expression: string;
  meaning: string;
  reading: string | null;
  /** 만들 새 문장 수 */
  count: number;
  /** 이미 있는 문장 (저장한 문장, 전에 만든 문장) — 겹치지 않게 */
  previous: string[];
  /** 저장한 문장의 번역. 정답에 해당하는 말을 표시하게 한다. 없으면 null */
  savedTranslation: string | null;
}

export interface QuizItemsInput {
  targetLang: string;
  nativeLang: string;
  level: string;
  /** 작문 문제도 만들지 */
  compose: boolean;
  /** 기본 태그도 고르게 할지 */
  tags: boolean;
  senses: QuizItemsSense[];
  /** 요미가나만 붙일 저장한 문장. 일본어가 아니면 빈 배열 */
  saved: string[];
}

const needsFurigana = (i: { targetLang: string }) => i.targetLang === "ja";

const FURIGANA = `
- "furigana" (in each cloze): the readings for the full sentence, with the blank filled in. List every word written with kanji in the order it appears, again each time it appears. "text" is the word exactly as written, okurigana included; "reading" is how it is read in that sentence, in hiragana, okurigana included. Leave out words without kanji.
Also return "saved": for every sentence under SAVED SENTENCES (by "key"), its "furigana" in the same form. Do not change those sentences.`;

/** 주제 태그 — tags.key와 같다. 슬랭은 주제와 따로 붙는다 */
export const TOPICS = ["daily", "travel", "work", "media", "news"];

/** '없음'이 정상인 답이어야 억지로 붙이지 않는다 (12/26 시험: 태그가 없어야 할 단어 20개에 두 번 모두 0번 붙임) */
const TAGS = `
- "topic": the one topic this expression belongs to, or "none". "none" is a normal answer and the right one for most everyday words. Choose a topic only if the expression itself, in this meaning, clearly belongs to it wherever it appears. Judge the expression, not its sentence: a general word saved from an airport or office sentence is still "none" (make, important, busy, although). If you hesitate, answer "none".
  "daily": set phrases said directly to another person, such as greetings, thanks, encouragement and replies. "travel": transport, airports, hotels, ordering and paying on a trip. "work": jobs, offices, classes and assignments. "media": shows, films, music, games and fan activity. "news": economy, politics and social issues.
- "slang": true only if the expression is slang, an internet abbreviation or a very informal word that would look wrong in formal writing. It is separate from "topic".`;

export function buildSystem(i: QuizItemsInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  return `You write practice items for a ${native}-speaking learner of ${lang} (CEFR ${i.level}).
For every listed expression meaning (by "key"), write:
- "clozes": exactly the requested number of NEW natural ${lang} sentences, each using the expression in that meaning. Give every sentence a different everyday situation and subject, and make none of them similar to the existing sentences. In each, replace the expression with "___" exactly once. "answer" is the exact text for the blank, so that putting it back gives a correct sentence: never repeat any part of the answer next to the blank. "accepted_answers" lists other fillings that are also correct there (no need for accent-less spellings; grading ignores accents). "translation" is the ${native} translation of the full sentence, with ** before and after the part that stands for the answer (신발을 **벗어** 주세요.): the shortest stretch that carries the meaning, a verb or adjective with its ending, a noun without its particle. If that meaning is split into two parts, mark each part. Mark only the occurrence that matches the blank. No marks if the translation has no such part.
  The rest of the sentence must give enough context to guess the expression. Order them from easiest to hardest.${
    i.compose
      ? `
- "compose": "prompt" is one short ${native} sentence that only describes an everyday situation in which someone would naturally say the expression (like "기차 안에서 직원에게 도착 시간을 묻는 상황입니다."). Never write the expression in it, say which word to use or tell the learner to write; the app shows those separately. "model_answer" is a good ${lang} answer, different from the cloze sentences.`
      : ""
  }${
    i.senses.some((s) => s.savedTranslation)
      ? `
- "saved_marked": where a saved translation is given, the same text copied exactly, with ** added by the same rule around the part that stands for the expression; otherwise "".`
      : ""
  }${needsFurigana(i) ? FURIGANA : ""}${i.tags ? TAGS : ""}
Keep sentences short and at about the learner's level.`;
}

export function buildUserText(i: QuizItemsInput): string {
  return `MEANINGS\n${
    i.senses.map((s) =>
      `- key=${s.key} | ${s.expression}${s.reading ? ` (${s.reading})` : ""} | ${s.meaning} | ${s.count} sentences${
        s.previous.length ? ` | existing sentences: ${s.previous.join(" / ")}` : ""
      }${s.savedTranslation ? ` | saved translation: ${JSON.stringify(s.savedTranslation)}` : ""}`
    ).join("\n")
  }${
    i.saved.length
      ? `\n\nSAVED SENTENCES\n${i.saved.map((s, k) => `- key=c${k} | ${JSON.stringify(s)}`).join("\n")}`
      : ""
  }`;
}

const CLOZE = {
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
const WORDS = {
  type: "array",
  items: {
    type: "object",
    properties: { text: { type: "string" }, reading: { type: "string" } },
    required: ["text", "reading"],
    additionalProperties: false,
  },
};
const CLOZE_JA = {
  ...CLOZE,
  properties: { ...CLOZE.properties, furigana: WORDS },
  required: [...CLOZE.required, "furigana"],
};
const SAVED = {
  type: "array",
  items: {
    type: "object",
    properties: { key: { type: "string" }, furigana: WORDS },
    required: ["key", "furigana"],
    additionalProperties: false,
  },
};
const COMPOSE = {
  type: "object",
  properties: { prompt: { type: "string" }, model_answer: { type: "string" } },
  required: ["prompt", "model_answer"],
  additionalProperties: false,
};

export function buildSchema(i: Pick<QuizItemsInput, "targetLang" | "compose" | "senses" | "tags">) {
  const { compose } = i;
  const marked = i.senses.some((s) => s.savedTranslation);
  const ja = needsFurigana(i);
  return {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            key: { type: "string" },
            clozes: { type: "array", items: ja ? CLOZE_JA : CLOZE },
            ...(compose ? { compose: COMPOSE } : {}),
            ...(marked ? { saved_marked: { type: "string" } } : {}),
            ...(i.tags ? { topic: { type: "string", enum: ["none", ...TOPICS] }, slang: { type: "boolean" } } : {}),
          },
          required: [
            "key",
            "clozes",
            ...(compose ? ["compose"] : []),
            ...(marked ? ["saved_marked"] : []),
            ...(i.tags ? ["topic", "slang"] : []),
          ],
          additionalProperties: false,
        },
      },
      ...(ja ? { saved: SAVED } : {}),
    },
    required: ["items", ...(ja ? ["saved"] : [])],
    additionalProperties: false,
  };
}

export interface Cloze {
  sentence: string;
  answer: string;
  accepted_answers: string[];
  translation: string;
  /** 번역에서 정답에 해당하는 자리. 표시가 없으면 없다 */
  translation_marks?: Mark[];
  /** 빈칸을 채운 문장의 요미가나 (일본어, 한자가 있을 때) */
  furigana?: FuriganaPart[];
}
export interface QuizItemsOut {
  key: string;
  clozes: Cloze[];
  compose: { prompt: string; model_answer: string } | null;
  /** 저장한 문장의 번역에서 표현에 해당하는 자리 */
  savedMarks: Mark[] | null;
  /** 붙일 기본 태그의 key. 맞는 것이 없으면 [], 답이 없거나 잘못됐으면 null */
  tags: string[] | null;
}

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const same = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** 빈칸을 채운 문장 */
export function filled(c: { sentence: string; answer: string }): string {
  return c.sentence.replace("___", () => c.answer);
}

/** 정답 끝(앞)이 빈칸 바로 옆에 한 번 더 있는지 — "慎重に"+"に決めた", "a pesar del"+"el frío", "instead of"+"of a pencil" */
export function repeatsAtBlank(c: { sentence: string; answer: string }): boolean {
  const [before, after] = c.sentence.normalize("NFKC").toLowerCase().split("___");
  const answer = c.answer.normalize("NFKC").toLowerCase();
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(answer)) {
    for (let k = 1; k <= answer.length; k++) {
      if (after.startsWith(answer.slice(-k)) || before.endsWith(answer.slice(0, k))) return true;
    }
    return false;
  }
  const words = (s: string) => s.match(/[\p{L}\p{N}']+|[^\s\p{L}\p{N}']/gu) ?? [];
  const [b, a, x] = [words(before), words(after), words(answer)];
  if (a[0] === x.at(-1) || (b.length > 0 && b.at(-1) === x[0])) return true;
  if (a[0] === "el" && ["del", "al", "de", "a"].includes(x.at(-1) ?? "")) return true;
  // "take our phones for granted" + "our phones"
  return a.length > 1 && x.some((w, i) => w === a[0] && x[i + 1] === a[1]);
}

/** 아는 key만. 빈칸이 정확히 하나가 아니거나, 정답이 빈칸 옆에 겹치거나, 이미 있는 문장과 같거나, 달라고 한 수를 넘는 문장은 버림 */
export function cleanOutput(
  raw: unknown,
  senses: Pick<QuizItemsSense, "key" | "count" | "previous" | "savedTranslation">[],
): QuizItemsOut[] {
  // deno-lint-ignore no-explicit-any
  const items = (raw as any)?.items;
  const byKey = new Map(senses.map((s) => [s.key, s]));
  const out: QuizItemsOut[] = [];
  for (const it of Array.isArray(items) ? items : []) {
    const s = byKey.get(str(it?.key));
    if (!s) continue;
    byKey.delete(s.key);
    const seen = new Set(s.previous.map(same));
    const clozes: Cloze[] = [];
    for (const c of Array.isArray(it?.clozes) ? it.clozes : []) {
      const translation = parseMarks(str(c?.translation));
      const x: Cloze = {
        sentence: str(c?.sentence),
        answer: str(c?.answer),
        accepted_answers: Array.isArray(c?.accepted_answers) ? c.accepted_answers.map(str).filter(Boolean) : [],
        translation: translation.text,
        ...(translation.marks.length ? { translation_marks: translation.marks } : {}),
      };
      if (clozes.length >= s.count || !x.answer || x.answer.includes("___")) continue;
      if (x.sentence.split("___").length !== 2 || repeatsAtBlank(x) || seen.has(same(filled(x)))) continue;
      seen.add(same(filled(x)));
      const furigana = annotate(filled(x), c?.furigana);
      if (furigana) x.furigana = furigana;
      clozes.push(x);
    }
    const p = it?.compose;
    out.push({
      key: s.key,
      clozes,
      compose: str(p?.prompt) && str(p?.model_answer)
        ? { prompt: str(p.prompt), model_answer: str(p.model_answer) }
        : null,
      savedMarks: s.savedTranslation ? marksFor(s.savedTranslation, str(it?.saved_marked)) : null,
      tags: it?.topic === "none" || TOPICS.includes(it?.topic)
        ? [...(it.topic === "none" ? [] : [it.topic]), ...(it.slang === true ? ["slang"] : [])]
        : null,
    });
  }
  return out;
}

/** 저장한 문장 → 요미가나. 받지 못한 문장은 빠진다 */
export function cleanSaved(raw: unknown, saved: string[]): Map<string, FuriganaPart[]> {
  // deno-lint-ignore no-explicit-any
  const list = (raw as any)?.saved;
  const out = new Map<string, FuriganaPart[]>();
  for (const x of Array.isArray(list) ? list : []) {
    const sentence = saved.find((_, k) => x?.key === `c${k}`);
    const parts = sentence ? annotate(sentence, x?.furigana) : null;
    if (sentence && parts) out.set(sentence, parts);
  }
  return out;
}
