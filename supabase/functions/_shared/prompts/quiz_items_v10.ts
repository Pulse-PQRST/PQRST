// 뜻마다 새 문장 문제 v10 (effort low)
//   Haiku 1회에 뜻 여러 개: 뜻마다 새 문장 빈칸(c) count개 + (필요하면) 작문(e) 1개
//   v1은 빈칸을 1개만 만들어 같은 문장이 계속 나왔다. 플래시카드 앞면 예문은 첫 문장을 그대로 쓴다
//   v3에서 바뀐 것: 일본어는 새 문장과 저장한 문장의 요미가나도 같이 받는다. 호출 수는 그대로다. 다른 언어는 v2와 같다
//   v4에서 바뀐 것: 작문 지시문은 상황만 쓴다. 써야 할 표현은 앱이 힌트로, 뜻은 따로 보여 준다
//   v5에서 바뀐 것: 번역에서 정답에 해당하는 말을 **로 표시하게 한다(새 문장과 저장한 문장). 앱이 굵게 보여 준다
//   v6에서 바뀐 것: 아직 태그가 없는 새 표현은 기본 태그(주제 하나와 슬랭)도 같이 고르게 한다. 애매하면 비운다
//   v7에서 바뀐 것: 태그는 추출이 먼저 고른다. 여기서는 제안 없이 저장된 표현만 묻고, 기준은 common.ts의 것을 같이 쓴다
//   v8에서 바뀐 것: 작문의 모범 답안에 배우는 표현을 꼭 쓴다. 빠진 답안(pasar → "¿Me alcanzas la sal?")이 5% 가까이 나왔다
//   v9에서 바뀐 것: 빈칸의 정답도 배우는 표현만 쓴다. bump into의 빈칸 5개 중 3개가 "ran into"였다. 비슷한 말은 accepted_answers로만 받는다
//   v10에서 바뀐 것: 온전한 문장(full)을 먼저 쓰게 하고, 빈칸에 정답을 넣은 문장과 같은지 코드로 본다. '___ del error'+'se dieron cuenta de'처럼
//   넣으면 틀리는 빈칸이 3% 나왔다. accepted_answers는 그대로 넣어 맞는 다른 말만 받는다. 꼴이 틀린 답(pull off)이 18%였다
import { annotate, type FuriganaPart } from "../furigana.ts";
import { type Mark, marksFor, parseMarks } from "../marks.ts";
import { badBlank, balanceQuotes, clashesAtBlank } from "../text.ts";
import { cleanTags, LANG_NAMES, TAG_RULES, TAG_SCHEMA } from "./common.ts";

export const PROMPT_VERSION = "quiz-items-v10";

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

export function buildSystem(i: QuizItemsInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  return `You write practice items for a ${native}-speaking learner of ${lang} (CEFR ${i.level}).
For every listed expression meaning (by "key"), write:
- "clozes": exactly the requested number of NEW natural ${lang} sentences, each using the expression in that meaning. Give every sentence a different everyday situation and subject, and make none of them similar to the existing sentences. First write the "full" sentence, then the same "sentence" with "___" in place of the expression, exactly once. "answer" is the exact text for the blank: the listed expression itself (inflected if needed), never a synonym (for "bump into", never "ran into"; a synonym may only go in "accepted_answers"), so that putting it back gives a correct sentence: never repeat any part of the answer next to the blank. "accepted_answers" lists other expressions that fit the blank exactly as written: the same tense, person and gender as "answer", without repeating a word next to the blank. Empty if you are not sure; not another form or spelling of "answer". "translation" is the ${native} translation of the full sentence, with ** before and after the part that stands for the answer (신발을 **벗어** 주세요.): the shortest stretch that carries the meaning, a verb or adjective with its ending, a noun without its particle. If that meaning is split into two parts, mark each part. Mark only the occurrence that matches the blank. No marks if the translation has no such part.
  The rest of the sentence must give enough context to guess the expression. Order them from easiest to hardest.${
    i.compose
      ? `
- "compose": "prompt" is one short ${native} sentence that only describes an everyday situation in which someone would naturally say the expression (like "기차 안에서 직원에게 도착 시간을 묻는 상황입니다."). Never write the expression in it, say which word to use or tell the learner to write; the app shows those separately. "model_answer" is one good ${lang} sentence for that situation, different from the cloze sentences. It must contain the expression itself (inflected if needed) in that meaning, never a synonym or a paraphrase; choose a situation where that is the natural thing to say.`
      : ""
  }${
    i.senses.some((s) => s.savedTranslation)
      ? `
- "saved_marked": where a saved translation is given, the same text copied exactly, with ** added by the same rule around the part that stands for the expression; otherwise "".`
      : ""
  }${needsFurigana(i) ? FURIGANA : ""}${i.tags ? TAG_RULES : ""}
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
    full: { type: "string" },
    sentence: { type: "string" },
    answer: { type: "string" },
    accepted_answers: { type: "array", items: { type: "string" } },
    translation: { type: "string" },
  },
  required: ["full", "sentence", "answer", "accepted_answers", "translation"],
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
            ...(i.tags ? TAG_SCHEMA : {}),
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
    // 受不了·来得及의 了는 문장 끝의 了와 다른 말이다 (我快受不了了)
    const own = /[不得]了$/u.test(answer);
    for (let k = own ? 2 : 1; k <= answer.length; k++) {
      if (after.startsWith(answer.slice(-k)) || before.endsWith(answer.slice(0, k))) return true;
    }
    return false;
  }
  const words = (s: string) => s.match(/[\p{L}\p{N}']+|[^\s\p{L}\p{N}']/gu) ?? [];
  const [b, a, x] = [words(before), words(after), words(answer)];
  // 프랑스어 주어와 재귀 대명사는 겹쳐 쓴다 (nous nous souvenons)
  const subject = b.at(-1) === x[0] && /^[nv]ous$/.test(x[0] ?? "") && x.length > 1;
  if (a[0] === x.at(-1) || (b.length > 0 && b.at(-1) === x[0] && !subject)) return true;
  if (a[0] === "el" && ["del", "al", "de", "a"].includes(x.at(-1) ?? "")) return true;
  // "take our phones for granted" + "our phones"
  return a.length > 1 && x.some((w, i) => w === a[0] && x[i + 1] === a[1]);
}

const bare = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** 정답에 든 대명사가 빈칸 뒤에 또 나오는지 — "pásame"+"me las tijeras", "pásala"+"la hoja", "lap it up"+"it" */
export function repeatsPronoun(lang: string, c: { sentence: string; answer: string }): boolean {
  const next = c.sentence.normalize("NFC").toLowerCase().split("___")[1]?.match(/^\s*(\p{L}+)/u)?.[1];
  const answer = c.answer.normalize("NFC").trim().toLowerCase();
  if (!next) return false;
  if (lang === "en") return /^(?:it|them|him|her|me|us|you)$/.test(next) && answer.split(/\s+/).includes(next);
  // 동사 한 낱말만 본다. la escuela + la profesora 같은 명사는 우연히 겹친다
  if (lang !== "es" || /\s/.test(answer) || !answer.endsWith(next)) return false;
  if (/^(?:me|te|se|nos|os|le|les)$/.test(next)) return true;
  // habla + la lengua는 맞다. 대명사가 붙은 꼴(pásala, comprarla)만
  return /^(?:lo|la|los|las)$/.test(next) && /[áéíóú]|r$/.test(answer.slice(0, -next.length));
}

/** 여러 낱말 표현인데 정답에 그 낱말이 하나도 없는지 — "shrug off"의 정답이 "get to you". 앞 두 글자만 봐서 활용은 통과한다 */
export function unrelatedAnswer(lang: string, expression: string, answer: string): boolean {
  if (!["en", "es", "fr"].includes(lang)) return false;
  const heads = (s: string) => (bare(s).match(/\p{L}{2,}/gu) ?? []).map((w) => w.slice(0, 2));
  const own = heads(expression);
  return own.length > 1 && !heads(answer).some((h) => own.includes(h));
}

/** 프랑스어 재귀 표현에서 주어 nous·vous가 빠졌는지 — "Au restaurant, ___ plat"+"nous sommes trompés de". 동사원형과 명령문은 주어 없이 쓴다 (il faut nous dépêcher, ne vous trompez pas) */
export function missesSubject(lang: string, expression: string, c: { sentence: string; answer: string }): boolean {
  if (lang !== "fr" || !/^s(?:e |['’])/iu.test(expression)) return false;
  const [, pronoun, verb = ""] = c.answer.toLowerCase().match(/^(nous|vous) (\p{L}+)/u) ?? [];
  return !!pronoun && !/(?:er|ir|re)$/.test(verb) && !/^\P{L}*ne ___/iu.test(c.sentence) &&
    !(c.sentence.toLowerCase().split("___")[0].match(/\p{L}+/gu) ?? []).some((w) => w === pronoun);
}

/**
 * 믿고 쓸 수 없는 다른 정답인지. 여기 들면 AI에 묻지 않고 늘 정답이라 의심스러우면 뺀다 — 빼도 채점할 때 AI가 본다
 *   옆말이 정답에 또 있다(Hay ___ gente + casi no hay), 정답과 꼴만 다르다(pulled off와 pull off)
 */
export function doubtfulAnswer(lang: string, c: { sentence: string; answer: string }, other: string): boolean {
  const x = { sentence: c.sentence, answer: other };
  // 가나로 쓴 답의 첫 글자는 앞 조사와 우연히 같을 수 있다 (昨日は___ + はやく)
  const kana = lang === "ja" && /^(?!を)[\p{Script=Hiragana}ー]+$/u.test(other) &&
    !c.sentence.split("___")[0].endsWith(other.slice(0, 2));
  const beside = kana && c.sentence.includes(`${other[0]}___`) ? c.sentence.replace(/.___/u, "___") : c.sentence;
  if (
    repeatsAtBlank({ sentence: beside, answer: other }) || badBlank(x.sentence, other) ||
    clashesAtBlank(lang, x.sentence, other)
  ) return true;
  if (repeatsPronoun(lang, x)) return true;
  if (!["en", "es", "fr"].includes(lang)) return false;
  const words = (s: string): string[] => bare(s).match(/[\p{L}\p{N}]+/gu) ?? [];
  const [before, after] = c.sentence.split("___").map(words);
  const [right, given] = [words(c.answer), words(other)];
  if ([before.at(-1), after[0]].some((w) => w && given.includes(w) && !right.includes(w))) return true;
  const alike = (a: string, b: string) => a.slice(0, 3) === b.slice(0, 3);
  return given.join(" ") !== right.join(" ") && given.every((w) => right.some((r) => alike(r, w)));
}

const ES_VERB = /(?:ar|er|ir)(?:se)?$/;

/** 아는 key만. 빈칸이 정확히 하나가 아니거나, 정답이 빈칸 밖에 또 보이거나, 앞의 관사와 안 맞거나, 배우는 표현이 아니거나, 이미 있는 문장과 같거나, 달라고 한 수를 넘는 문장은 버림 */
export function cleanOutput(
  raw: unknown,
  senses: (Pick<QuizItemsSense, "key" | "count" | "previous" | "savedTranslation"> & { expression?: string })[],
  lang = "",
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
      const translation = parseMarks(balanceQuotes(str(c?.translation)));
      const x: Cloze = {
        sentence: balanceQuotes(str(c?.sentence)),
        answer: str(c?.answer),
        accepted_answers: Array.isArray(c?.accepted_answers) ? c.accepted_answers.map(str).filter(Boolean) : [],
        translation: translation.text,
        ...(translation.marks.length ? { translation_marks: translation.marks } : {}),
      };
      if (clozes.length >= s.count || !x.answer || x.answer.includes("___")) continue;
      if (x.sentence.split("___").length !== 2 || repeatsAtBlank(x) || badBlank(x.sentence, x.answer)) continue;
      if (clashesAtBlank(lang, x.sentence, x.answer)) continue;
      const word = s.expression ?? "";
      if (unrelatedAnswer(lang, word, x.answer) || missesSubject(lang, word, x)) continue;
      if ((lang !== "es" || ES_VERB.test(bare(word))) && repeatsPronoun(lang, x)) continue;
      x.accepted_answers = x.accepted_answers.filter((a) => !doubtfulAnswer(lang, x, a));
      // 먼저 쓴 온전한 문장과 다르면 빈칸을 잘못 뚫은 것이다 (Se dieron cuenta del error → ___ del error + de)
      if (str(c?.full) && same(str(c.full)) !== same(filled(x))) continue;
      if (seen.has(same(filled(x)))) continue;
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
        ? { prompt: str(p.prompt), model_answer: balanceQuotes(str(p.model_answer)) }
        : null,
      savedMarks: s.savedTranslation ? marksFor(s.savedTranslation, str(it?.saved_marked)) : null,
      tags: cleanTags(it),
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
