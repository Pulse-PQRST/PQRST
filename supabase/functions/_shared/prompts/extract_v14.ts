// 추출 프롬프트 v14. analyze가 캡처마다 한 번 호출한다
//   4·5차 피드백을 기준으로 처음부터 다시 썼다. 길게 늘이지 말고 짧은 원칙으로 유지한다.
//   출력 모양(SCHEMA)과 검사(cleanOutput)는 v3와 같고, 후보 상한만 8 → 20이다.
//   v5에서 바뀐 것: 프랑스어(지원 언어, 명사의 성·관사·복수), expression은 문장 속 형태 그대로.
//   v4는 일본어 활용형을 가끔 기본형으로 내서(潰れてて → 潰れる) 저장한 문장으로 빈칸 문제를 못 만들었다
//   v6에서 바뀐 것: 후보마다 기본 태그(주제 하나와 슬랭)도 제안한다. 검토 화면에서 보고 고친다
//   v7에서 바뀐 것: 문장 없이 단어만 보내면 오타를 바로잡는다. 전에는 틀린 철자로 저장하고 팁에 '~의 오타'라고 적었다
//   v8에서 바뀐 것: 뜻을 모국어로 쓰라는 말을 뜻 규칙과 입력 바로 앞에 다시 적는다. 지금 언어와 다른 언어의 단어만 보내면
//   뜻이 영어나 그 언어로 나올 때가 있었다 (단어 48개를 두 번씩: v7 25개, v8 0개)
//   v9에서 바뀐 것: 제 레벨의 단어는 배우는 중이라 추천한다. 전에는 A1 학습자가 A1 단어를 다 안다고 봐서 47개 중 46개가 '쉬움'이었고,
//   자동 저장을 켠 입문자는 쉬운 글을 보내면 아무것도 저장되지 않았다
//   v10에서 바뀐 것: 20개가 넘으면 학습자의 레벨에 가까운 것을 남긴다. 전에는 쉬운 것부터 빼서 A1 학습자가 긴 글을 보내면
//   sea, eat, read가 빠지고 reluctantly, evacuate가 저장됐다
//   v11에서 바뀐 것: 팁은 해요체로 쓴다 (앱의 나머지 문구와 채점 설명이 해요체인데 '~다', '~니다', 명사형이 섞여 나왔다).
//   v12에서 바뀐 것: 이름(base_form)과 뜻·성·읽기가 한 낱말을 가리키게 한다. actrice가 이름은 acteur, 뜻은 '여배우'로 저장됐다.
//   중국어 결과보어(吃饱)는 붙여서 뽑고, 줄 끝에서 하이픈으로 끊긴 낱말은 잇고, 다른 뜻은 그 언어에서 쓰는 뜻만 적는다
//   v13에서 바뀐 것: 쓴 꼴을 이름으로 두는 것은 여성을 가리키는 명사와 뜻·말투가 달라지는 말만. v12는 '성이 바뀌면'이라고 적어서
//   형용사까지 simpática, sautées로 저장됐다
//   v14에서 바뀐 것: 표현의 이름에서 사람은 one's·someone으로 두고, 바꿔 끼울 수 있는 목적어만 뺀다. 목적어를 다 빼라고 적어서
//   threw me under the bus가 throw under the bus로 저장됐다. 인사말은 말하는 그대로, 〜ちゃう 같은 일본어 어미는 떼고 저장한다
//   사투리와 거친 말은 표준어로 바꾸지 않고 쓴 말로 저장하고, 표준어는 팁에 적는다 (おもろい가 おもしろい로 저장됐다)
//   비교는 supabase/scripts/eval-extract.ts, 오타는 eval-typo.ts, 레벨별 추천은 eval-level.ts
// 프롬프트를 바꾸면 버전을 올리고 새 파일로 (captures.prompt_version·llm_calls.prompt_version에 남음)
import { nullable } from "../anthropic.ts";
import { joinLines, kataToHira, straightQuotes } from "../text.ts";
import {
  cleanGrammar,
  cleanTags,
  type Grammar,
  LANG_NAMES,
  LEVELS,
  plainGloss,
  TAG_SCHEMA,
  TOPIC_HELP,
} from "./common.ts";

export type { Grammar };

export const PROMPT_VERSION = "extract-v14";

/** 앱이 지원하는 학습 언어 — 이 밖의 언어는 "other" */
export const SUPPORTED_LANGS = ["en", "es", "fr", "ja", "zh"] as const;

/** 캡처 1건의 후보 상한. 쉬운 단어도 뽑으므로 v3(8)보다 크다. 프롬프트의 숫자와 같아야 한다 */
export const MAX_CANDIDATES = 20;

export interface ExistingSense {
  sense_id: string;
  lang: string;
  expression: string;
  meaning: string;
}

export interface ExtractInput {
  /** 지금 고른 학습 언어 — 여러 언어가 섞였을 때만 우선 */
  targetLang: string;
  nativeLang: string;
  /** 학습 언어별 레벨 (user_languages). 없는 언어는 A1로 본다 */
  levels: Record<string, string>;
  text: string | null; // 이미지면 null
  hasImage: boolean;
  existing: ExistingSense[];
}

export function buildSystem(i: ExtractInput): string {
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  const studied = Object.entries(i.levels).map(([l, lv]) => `${LANG_NAMES[l] ?? l} (${l}) at CEFR ${lv}`).join(", ") ||
    "nothing yet";
  const current = LANG_NAMES[i.targetLang] ?? i.targetLang;
  const input = i.hasImage
    ? `The input is a screenshot. If the user marked part of it (circled, highlighted, boxed), use only that part. Otherwise use all the foreign-language text on the screen, not just the biggest block, and skip the app's own interface (buttons, timestamps, user names). "source_text": the text you used, line by line.`
    : `Use all of the input text. "source_text": copy it.`;

  return `You help a ${native}-speaking learner save words and expressions from something they read or watched. They study: ${studied}.
List the words and expressions in the input that a learner might look up. Write every meaning, tip and translation in ${native}. The app folds easy words away, so list them too and mark them easy; missing a word is worse than listing an easy one.

Language
Use the supported language (en, es, fr, ja, zh) the text is written in, studied or not. If several appear, prefer one the learner studies, ${current} first. If there is no supported text, "language" is "other" and the lists are empty. If the learner does not study the language, treat them as A1.

Input
${input}

What to list
- Every content word (noun, verb, adjective, adverb), once, in order of first appearance. Not function words, numbers or names.
- Every piece of slang and every abbreviation (ts, icl, ngl, 草, yyds), as the whole phrase that carries the slang meaning. Dictionaries miss these, so learners need them most.
- A multi-word expression only when its meaning or its wording has to be learned as a whole: give up, take place, take care of, do the dishes, at least, a lot of, as soon as, break the ice, dar su brazo a torcer, a verb with its result (吃饱). Ordinary combinations stay single words: early this month → early, heavy rain → heavy, rain, take a shower / have a look / pay attention to → shower, look, attention, depend on → depend. If you can swap one word and the phrase still works the same way (early next month), it is not an expression. When unsure, use single words. Do not also list the words of an expression you listed. A compound noun written with a space (ice cream) is one word.
- At most ${MAX_CANDIDATES}. If there are more, keep the ones closest to the learner's level: first drop words clearly below it, then the words furthest above it. For an A1 learner nothing is below, so keep the simple everyday words (chair, cook, 新しい) and drop the rare ones (hypothesis, ambiguous). Never drop slang or multi-word expressions.

Contexts
Each sentence that contains a candidate, once, with ids c1, c2, …, copied as written, except that a word split by a hyphen at a line end is joined again. In scattered text such as slides or chats, a line counts as a sentence. Give its ${native} translation, and is_truncated if it is cut off. If the input has no sentence (a lone word or a word list), contexts is empty and context_id is "".

Spelling
- A lone word or a word list was typed by the learner, who may have misspelled it. Give the word they meant, in its correct spelling with its accents, as "expression" (recieve → receive, corazon → corazón, brake the ice → break the ice), and fill in every field as if they had typed it correctly. Do not correct slang, abbreviations, deliberate spellings (thicc, gonna), regional spellings (colour) or rare words: they are not mistakes. If what they typed is itself a word, keep it. If it could be a misspelling in more than one language, take ${current}.
- In a sentence, keep the word as written in "expression" and give the correct spelling of a mistake in "base_form". Dialect, slang and a word spelled the way it is said (nothin') are not mistakes.
- Never mention a spelling mistake in a meaning or a tip.

Fields
- expression: the exact characters of the sentence, in the form they have there, without surrounding punctuation. Never turn it into the dictionary form: from 窓が閉まってて take 閉まってて, from 何も知らずに take 知らず, from 楽しかった take 楽しかった. Only a pattern whose parts stand apart is joined with … (不但…而且, not only … but also); list such patterns too. Lower-case capitals that are there only because of a sentence or line start, a title or button, or emphasis (REALLY good → really); keep capitals for names, the pronoun "I" and acronyms, and mark those with proper_noun.
- base_form: the headword a dictionary lists (閉まる, 知る, 楽しい), or null if the expression already is one. The card shows this form with the fields below, so they must describe it: a noun for a woman is its own headword (waitress, not waiter), and so is a word whose meaning the headword would lose, and a dialect, slang or casual word, or one spelled the way it is said: its own dictionary form, never the standard word (cuppa, not cup of tea; ちゃうかった → ちゃう, not 違う) and put the standard word in "tip"; in Japanese, a contracted or helper-verb ending is only conjugation (言ってみた → 言う). For an expression, write one's and someone for the people in it (made up my mind → make up one's mind, gave me a hand → give someone a hand), and leave out only an object that another could replace (handed the keys over → hand over; but cut it out stays). A greeting or another set phrase that is always said this way is its own headword (いってらっしゃい). Abbreviations stay as written.
- kind: word, phrase (a fixed expression you can work out once you know it) or idiom (figurative). pos: the part of speech; for an expression that is not a verb, "phrase" or "idiom".
- is_easy: the learner surely knows it already. recommended: they probably do not and it is worth saving; slang and idioms usually are. Never both. A learner at a level is still learning the words of that level, so those are recommended, and words clearly below it are easy. An A1 learner has only just started: apart from greetings, numbers and the most basic function words, every word is new to them, however simple it looks (friend, rain, eat, 映画).
- senses: the meaning used here first (the only one with in_context true), plus up to two other meanings common in that language if a learner could confuse them. Easy words get only the meaning used here.
  - meaning: a short ${native} dictionary gloss of the headword (${native} also for a lone word), in the same part of speech and positive even in a negative sentence. No notes in parentheses, except the full form of an abbreviation: "<meaning> (= I can't lie)".
  - reading: always given for Japanese and Chinese, for the base form. Japanese in hiragana, Chinese in pinyin with tone marks and spaces between syllables; null for other languages.
  - cefr: the level of the word in this meaning on its own, the same whatever the sentence or the learner.
  - grammar: of the headword. Spanish and French nouns gender, article (French le, la, or l' before a vowel sound) and plural (per meaning); Japanese verb_class or adj_class; Chinese nouns measure_word; everything else null.
  - tip: usually null. Only a specific fact the meaning does not already give: a false friend, a fixed preposition, an irregular form, that it is rude. Never restate the meaning or say something general; being slang or informal is not a tip. One short sentence, two at most; in Korean always 해요체 (~해요, ~예요, ~하세요), never ending in ~다, ~니다 or a noun. Null for easy words.
  - matched_sense_id: if this is the same meaning as one under SAVED MEANINGS (same expression, any form, same language), its sense_id; otherwise null. When unsure, null.
- topic: the one topic this expression belongs to, or "none". "none" is a normal answer and the right one for most everyday words. Choose a topic only if the expression itself, in the meaning used here, clearly belongs to it wherever it appears. Judge the expression, not the text it came from: a general word from an airport or office text is still "none" (make, important, busy, although). If you hesitate, answer "none".
  ${TOPIC_HELP}
- slang: true only if the expression is slang, an internet abbreviation or a very informal word that would look wrong in formal writing. It is separate from topic.`;
}

export function buildUserText(i: ExtractInput): string {
  const saved = i.existing.length
    ? i.existing.map((e) => `- sense_id=${e.sense_id} | ${e.lang} | ${e.expression} | ${e.meaning}`).join("\n")
    : "(none)";
  // 낱말 하나만 있는 글에는 뜻을 배우는 언어로 적을 때가 있어서 입력 바로 앞에 한 번 더 적는다
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  return `SAVED MEANINGS\n${saved}\n\nWrite every meaning, tip and translation in ${native}.\n\nINPUT\n${
    i.text ?? "(see the image)"
  }`;
}

const grammarSchema = {
  type: "object",
  properties: {
    gender: nullable({ type: "string", enum: ["m", "f", "n"] }),
    article: nullable({ type: "string" }),
    plural: nullable({ type: "string" }),
    verb_class: nullable({ type: "string", enum: ["godan", "ichidan", "irregular"] }),
    adj_class: nullable({ type: "string", enum: ["i", "na"] }),
    measure_word: nullable({ type: "string" }),
  },
  required: ["gender", "article", "plural", "verb_class", "adj_class", "measure_word"],
  additionalProperties: false,
};

export const SCHEMA = {
  type: "object",
  properties: {
    language: { type: "string" },
    source_text: { type: "string" },
    contexts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          text: { type: "string" },
          translation: { type: "string" },
          is_truncated: { type: "boolean" },
        },
        required: ["id", "text", "translation", "is_truncated"],
        additionalProperties: false,
      },
    },
    candidates: {
      type: "array",
      items: {
        type: "object",
        properties: {
          context_id: { type: "string" },
          expression: { type: "string" },
          proper_noun: { type: "boolean" },
          base_form: nullable({ type: "string" }),
          kind: { type: "string", enum: ["word", "phrase", "idiom"] },
          pos: { type: "string", enum: ["noun", "verb", "adjective", "adverb", "phrase", "idiom", "other"] },
          recommended: { type: "boolean" },
          is_easy: { type: "boolean" },
          senses: {
            type: "array",
            items: {
              type: "object",
              properties: {
                meaning: { type: "string" },
                reading: nullable({ type: "string" }),
                cefr: { type: "string", enum: ["A1", "A2", "B1", "B2", "C1", "C2"] },
                grammar: grammarSchema,
                tip: nullable({ type: "string" }),
                in_context: { type: "boolean" },
                matched_sense_id: nullable({ type: "string" }),
              },
              required: ["meaning", "reading", "cefr", "grammar", "tip", "in_context", "matched_sense_id"],
              additionalProperties: false,
            },
          },
          ...TAG_SCHEMA,
        },
        required: [
          "context_id",
          "expression",
          "proper_noun",
          "base_form",
          "kind",
          "pos",
          "recommended",
          "is_easy",
          "senses",
          "topic",
          "slang",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["language", "source_text", "contexts", "candidates"],
  additionalProperties: false,
};

// ---------------------------------------------------------------------------
// 출력 검사 — 스키마를 지켜도 내용 규칙(개수, in_context 1개, 아는 sense_id만, context_id, ja·zh 읽기)은 코드로 한 번 더
// ---------------------------------------------------------------------------
export interface SenseOut {
  meaning: string;
  reading: string | null;
  cefr: string | null;
  grammar: Grammar;
  tip: string | null;
  in_context: boolean;
  matched_sense_id: string | null;
}

export interface CandidateOut {
  expression: string;
  base_form: string | null;
  kind: "word" | "phrase" | "idiom" | null;
  pos: string;
  recommended: boolean;
  is_easy: boolean;
  context_sentence: string | null;
  context_translation: string | null;
  context_truncated: boolean;
  senses: SenseOut[];
  /** 제안하는 기본 태그의 key. 맞는 것이 없으면 [], 답이 없으면 null (MCP) */
  tags: string[] | null;
}

export interface ExtractOutput {
  language: string;
  source_text: string;
  candidates: CandidateOut[];
  /** 검사에서 고친 것 (llm_output에 남겨 프롬프트 개선에 씀) */
  warnings: string[];
}

const KINDS = ["word", "phrase", "idiom"] as const;
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const optStr = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const KANA_ONLY = /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u;

/**
 * 문장 첫머리라서 대문자인 첫 글자를 소문자로 (Ostensibly → ostensibly).
 * 그대로 두는 것: 고유명사(proper_noun), 약어(첫 낱말에 대문자가 또 있음), 영어 대명사 I(I, I'm, I'd …), 대소문자가 없는 글자
 */
export function lowerInitial(s: string, lang: string, properNoun: boolean): string {
  if (properNoun || !s) return s;
  // 앞의 문장부호(¿ ¡ " ' ( 등)는 건너뛰고 첫 글자를 봄 — ¿Qué tal → ¿qué tal
  const lead = s.match(/^[^\p{L}\p{N}]*/u)?.[0] ?? "";
  const rest = s.slice(lead.length);
  const [first = ""] = [...rest];
  if (!first || first === first.toLowerCase()) return s;
  if (/^\S+?\p{Lu}/u.test(rest)) return s; // 약어 (NASA, TV, T&Cs, Wi-Fi)
  if (lang === "en" && /^I(?=$|[\s'’])/u.test(rest)) return s;
  return lead + first.toLowerCase() + rest.slice(first.length);
}

/** 문장에 적힌 대소문자 그대로. 문장 가운데의 Friday를 friday라고 줄 때가 있다. 못 찾거나 낱말이 여럿이면(Turn Off, Get lost) 받은 그대로 */
function asWritten(expression: string, sentence: string): string {
  if (/\s/.test(expression)) return expression;
  const at = sentence.toLowerCase().indexOf(expression.toLowerCase());
  const written = at < 0 ? "" : sentence.slice(at, at + expression.length);
  return isCapitalized(written, sentence) ? written : expression;
}

/** 문장 가운데서 대문자로 쓴 말인지 (See you on Friday의 Friday). 강조한 말(I am SO tired)과 제목처럼 낱말마다 대문자인 문장은 알 수 없어 아니라고 본다 */
export function isCapitalized(expression: string, sentence: string): boolean {
  const words = sentence.match(/\p{L}[\p{L}'’-]*/gu) ?? [];
  const capitals = words.filter((w) => /^\p{Lu}/u.test(w)).length;
  if (!/^\p{Lu}/u.test(expression) || /^\p{Lu}{2}/u.test(expression) || capitals * 2 > words.length) return false;
  const at = sentence.indexOf(expression);
  return at > 0 && /[\p{L}\p{N}][,;]?\s+$/u.test(sentence.slice(0, at));
}

/** 만화·썸네일처럼 전부 대문자로 쓴 글인지. 세 낱말부터 본다 (TV만 있는 줄은 약어일 수 있다) */
export function isShouting(sentence: string): boolean {
  const words = sentence.match(/\p{L}[\p{L}'’-]*/gu) ?? [];
  return words.length >= 3 && words.every((w) => /^[\p{Script=Latin}'’-]+$/u.test(w) && w === w.toUpperCase());
}

/** 전부 대문자인 글에서 뽑은 표현은 소문자로 (DRILL → drill). 이름·약어(proper_noun)와 영어 I는 그대로 */
function unshout(s: string, lang: string, properNoun: boolean): string {
  if (properNoun || s !== s.toUpperCase()) return s;
  const low = s.toLowerCase();
  return lang === "en" ? low.replace(/(?<!\p{L})i(?!\p{L})/gu, "I") : low;
}

/** 숙어에서 빠뜨린 it을 되돌린다 (got it over with → get over with). switch it off 같은 구동사의 it은 바꿔 끼우는 목적어라 뺀 것이 맞다 */
function withIt(base: string, expression: string, lang: string, kind: unknown): string {
  const said = expression.toLowerCase().split(/\s+/);
  const words = base.split(/\s+/);
  if (lang !== "en" || kind !== "idiom" || said[1] !== "it" || said.length !== words.length + 1) return base;
  return words.includes("it") ? base : [words[0], "it", ...words.slice(1)].join(" ");
}

/** 글자가 같아도 일본어와 중국어의 뜻이 다른 말. 모델이 둘째 뜻으로 다른 언어의 뜻을 붙일 때가 있다 */
const OTHER_LANGUAGE: Record<string, Record<string, RegExp>> = {
  zh: {
    手纸: /편지/,
    老婆: /노파|늙은/,
    汽车: /기차/,
    新闻: /신문/,
    丈夫: /튼튼|건강/,
    勉强: /공부/,
    经理: /경리|회계/,
    告诉: /고소/,
    床: /마루|바닥/,
    汤: /온천|뜨거운 물/,
    猪: /멧돼지/,
  },
  ja: {
    手紙: /휴지|화장지/,
    老婆: /아내|마누라/,
    汽車: /자동차/,
    新聞: /뉴스/,
    丈夫: /남편/,
    勉強: /억지|간신히/,
    経理: /지배인|매니저/,
    床: /침대/,
    湯: /^국|수프/,
    猪: /^돼지/,
  },
};
const isOtherLanguageGloss = (lang: string, word: string, meaning: string) =>
  OTHER_LANGUAGE[lang]?.[word]?.test(meaning) ?? false;

/**
 * knownSenseIds: 기존 뜻 id → 그 언어. 알아낸 언어의 것이 아닌 matched_sense_id는 null로 (환각·다른 언어 방지)
 * fallbackLang: 모델이 언어를 안 줬을 때 (지금 학습 언어)
 */
export function cleanOutput(
  raw: unknown,
  knownSenseIds: Map<string, string>,
  fallbackLang: string,
  /** 문맥을 못 찾은 후보에 첫 문맥을 붙일지. MCP는 문맥 없이 보낸 표현이 있어서 끈다 */
  guessContext = true,
): ExtractOutput {
  // deno-lint-ignore no-explicit-any
  const r = raw as any;
  const warnings: string[] = [];
  const said = str(r?.language).toLowerCase();
  const language = (SUPPORTED_LANGS as readonly string[]).includes(said)
    ? said
    : said === "other"
    ? "other"
    : fallbackLang;
  if (language !== said) warnings.push(`language_fallback:${said || "(empty)"}`);
  const targetLang = language;
  const needsReading = targetLang === "ja" || targetLang === "zh";

  const contexts = new Map<string, { text: string; translation: string | null; is_truncated: boolean }>();
  for (const c of Array.isArray(r?.contexts) ? r.contexts : []) {
    const id = str(c?.id);
    const text = joinLines(str(c?.text));
    if (!id || !text || contexts.has(id)) continue;
    contexts.set(id, { text, translation: optStr(c?.translation), is_truncated: c?.is_truncated === true });
  }

  const allShouting = isShouting([...contexts.values()].map((c) => c.text).join(" ")); // "NO WAY!"처럼 짧은 문장도

  const candidates: CandidateOut[] = [];
  const seen = new Set<string>();
  for (const c of language === "other" ? [] : Array.isArray(r?.candidates) ? r.candidates : []) {
    const sentence = contexts.get(str(c?.context_id))?.text ?? "";
    const written = asWritten(str(c?.expression), sentence);
    // 낱말이 여럿이고 기본형이 소문자면 버튼 이름처럼 대문자로 쓴 것이다 (Please Turn Off your phone)
    const lowered = /\s/.test(written) && str(c?.base_form) === written.toLowerCase();
    const proper = c?.proper_noun === true || (!lowered && isCapitalized(written, sentence));
    const shouting = allShouting || isShouting(sentence);
    const tidy = (x: unknown) => {
      const form = straightQuotes(joinLines(str(x)));
      return lowerInitial(shouting ? unshout(form, targetLang, proper) : form, targetLang, proper);
    };
    const expression = tidy(written);
    if (!expression) continue;
    const lowerBase = optStr(c?.base_form) ? withIt(tidy(c.base_form), expression, targetLang, c?.kind) : null;
    const sameBase = lowerBase === expression || (proper && lowerBase === expression.toLowerCase());
    const baseForm = sameBase ? null : lowerBase;
    const key = (baseForm ?? expression).toLowerCase();
    if (seen.has(key)) continue;

    let senses: SenseOut[] = (Array.isArray(c?.senses) ? c.senses : [])
      // deno-lint-ignore no-explicit-any
      .map((s: any) => ({
        meaning: plainGloss(str(s?.meaning), optStr(c?.pos), expression, baseForm),
        reading: optStr(s?.reading),
        cefr: LEVELS.includes(str(s?.cefr)) ? str(s.cefr) : null,
        grammar: cleanGrammar(s?.grammar, optStr(s?.reading)),
        tip: optStr(s?.tip),
        in_context: s?.in_context === true,
        matched_sense_id: optStr(s?.matched_sense_id) && knownSenseIds.get(str(s.matched_sense_id)) === targetLang
          ? str(s.matched_sense_id)
          : null,
      }))
      .filter((s: SenseOut) => s.meaning)
      .slice(0, 3);
    if (!senses.length) continue;

    // in_context는 정확히 1개 (없으면 첫 번째)
    const first = Math.max(0, senses.findIndex((s) => s.in_context));
    senses = senses.map((s, i) => ({ ...s, in_context: i === first }))
      .filter((s) => s.in_context || !isOtherLanguageGloss(targetLang, baseForm ?? expression, s.meaning));
    // 같은 기존 뜻에 두 번 매칭되면 뒤의 것은 새 뜻으로
    const used = new Set<string>();
    senses = senses.map((s) => {
      if (!s.matched_sense_id) return s;
      if (used.has(s.matched_sense_id)) return { ...s, matched_sense_id: null };
      used.add(s.matched_sense_id);
      return s;
    });
    // 읽기: ja·zh만. 가나로만 된 일본어 표현은 비어 있으면 표현 자체(히라가나)로 채움, 그 밖에 빈 것은 경고
    const form = baseForm ?? expression;
    senses = senses.map((s) => {
      if (!needsReading) return { ...s, reading: null };
      if (s.reading) return s;
      if (targetLang === "ja" && KANA_ONLY.test(form)) return { ...s, reading: kataToHira(form) };
      warnings.push(`missing_reading:${form}`);
      return s;
    });
    // 쉬운 단어엔 tip 없음
    const recommended = c?.recommended === true;
    const isEasy = !recommended && c?.is_easy === true;
    if (isEasy) senses = senses.map((s) => ({ ...s, tip: null }));

    // 문맥: 추출에서 context_id가 틀렸으면 첫 문맥으로 (경고)
    let ctx = contexts.get(str(c?.context_id));
    if (!ctx && contexts.size && guessContext) {
      warnings.push(`unknown_context_id:${str(c?.context_id) || "(empty)"}`);
      ctx = contexts.values().next().value;
    }

    seen.add(key);
    candidates.push({
      expression,
      base_form: baseForm,
      kind: KINDS.includes(str(c?.kind) as (typeof KINDS)[number]) ? str(c.kind) as CandidateOut["kind"] : null,
      pos: str(c?.pos) || "other",
      recommended,
      is_easy: isEasy,
      context_sentence: ctx?.text ?? null,
      context_translation: ctx?.translation ?? null,
      context_truncated: ctx?.is_truncated ?? false,
      senses,
      tags: cleanTags(c),
    });
    if (candidates.length >= MAX_CANDIDATES) break;
  }
  return { language, source_text: str(r?.source_text), candidates, warnings };
}
