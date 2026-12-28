// 직접 입력 뜻 만들기 v9 (effort low) — 후보에 없는 표현을 넣으면 뜻 하나를 채운다
//   추출 프롬프트의 뜻 모양(cefr·grammar·reading·tip)을 그대로 써서 저장 경로가 같다
//   v2에서 바뀐 것: 기본 태그도 제안한다
//   v3에서 바뀐 것: 사용자가 뜻을 적었으면(뜻 추가) 그 뜻으로 나머지를 채운다. 뜻이 없으면 v2와 같다
//   v4에서 바뀐 것: 오타를 바로잡은 expression을 돌려준다. 전에는 뜻이나 팁에 '~의 오타'라고 적었다
//   v5에서 바뀐 것: 뜻을 정말 하나만 준다. 전에는 문장 없이 적은 다의어에 '이륙하다; 옷을 벗다; 떠나다'처럼 다른 뜻을 한 뜻에 섞었다
//   v6에서 바뀐 것: 원문에 없는 표현과 문장 전체도 뜻을 준다. 전에는 '진짜 표현이 아니면 비운다'를 넓게 봐서 rizz나 긴 문장에 자주 빈 뜻을 줬다
//   v7에서 바뀐 것: 뜻과 읽는 법을 기본형의 것으로 준다. 카드 앞면은 기본형인데 전에는 활용형의 것을 줘서 忘れる 뒤에 '잊었습니다, わすれました'가 나왔다
//   팁은 해요체로 쓴다 (추출 v11과 같음)
//   v8에서 바뀐 것: 관사를 적으면 그 성의 뜻을 준다(le tour 차례, la tour 탑). 문장과 인사말은 줄이지 않고 옮긴다. 이름을 먼저 정하고
//   뜻·읽기·문법이 그 이름을 설명한다. 이름에서 관사를 떼는 것은 define.ts가 한다
//   v9에서 바뀐 것: 사투리와 거친 말은 표준어로 바꾸지 않는다 (おもろい의 이름이 おもしろい였다). 추출 v14와 같음
import { nullable } from "../anthropic.ts";
import { LANG_NAMES, TAG_RULES, TAG_SCHEMA } from "./common.ts";

export const PROMPT_VERSION = "define-v9";

export interface DefineInput {
  targetLang: string;
  nativeLang: string;
  level: string;
  expression: string;
  sentence: string | null;
  /** 사용자가 적은 뜻 (뜻 추가). 없으면 null */
  meaning: string | null;
}

export function buildSystem(i: DefineInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  // 뜻 추가·고치기에서는 카드 앞면이 이미 저장한 글자 그대로다. 기본형의 읽기를 주면 앞면과 어긋난다
  const readingOf = i.meaning
    ? `of EXPRESSION exactly as typed, not of the base form`
    : `of the base form, or of EXPRESSION itself if "base_form" is null, as it is read in the SENTENCE`;
  const reading = i.targetLang === "ja"
    ? `"reading": always given, in hiragana: ${readingOf} (忘れました → ${i.meaning ? "わすれました" : "わすれる"}).`
    : i.targetLang === "zh"
    ? `"reading": Hanyu Pinyin with tone marks, syllables separated by spaces. Always given: ${readingOf}.`
    : `"reading": null.`;
  // 일본어는 축약형(〜ちゃう)을 사투리로 보고 남길 때가 있어 따로 적는다
  const casual = i.targetLang === "ja"
    ? `(ちゃうかった → ちゃう, not 違う); but a contracted or helper-verb ending is only conjugation (言っちゃった → 言う)`
    : `(cuppa → null, not cup of tea)`;
  return `A ${native}-speaking learner of ${lang} (CEFR ${i.level}) wants to save the ${lang} expression below.
${
    i.meaning
      ? `The learner already wrote the MEANING. Copy it as "meaning" and fill in the other fields for the expression in that meaning.`
      : `Give the one meaning it has in the sentence (or, if there is no sentence or the expression is not in it, only its single most common meaning), in ${native}, short like a dictionary gloss, with no notes in parentheses. It becomes one flashcard, so never join different meanings ("bat" → "박쥐", not "박쥐, 방망이"). If the learner typed an article, take the meaning the noun has with that gender (es el cura → "신부", la cura → "치료"). Use a comma only between two words that mean the same here ("힘든, 어려운"). The flashcard shows "base_form", so decide it first; the gloss, reading and grammar all describe that word, not the form that was typed. Put the gloss in its own dictionary form too: no tense, negation, plural, comparison, politeness or connective ending from it (giving up → "포기하다", fui → "가다", 楽しかった → "즐겁다", 食べられない → "먹을 수 있다", children → "아이", harder → "어려운"). Only something said as a whole (a sentence, a greeting) is different: its "meaning" is a natural translation of all of it, in the same tense and politeness. The other fields are for that one meaning.`
  }
- "expression": EXPRESSION copied, or, if the learner misspelled it, the word they meant in its correct spelling with its accents (recieve → receive, corazon → corazón, brake the ice → break the ice, こんにちわ → こんにちは). Fill in the other fields as if they had typed it correctly, and never mention the mistake in "meaning" or "tip". Slang, abbreviations, deliberate spellings (thicc, gonna), regional spellings (colour) and rare words are not mistakes. If what they typed is itself a word, or stands in the SENTENCE, copy it.
- "base_form": the form a dictionary lists it under (fui → ir, 忘れました → 忘れる, made up my mind → make up one's mind), with a capital letter only if the dictionary has one (Serendipity → serendipity, Monday stays), or null if that is the same as "expression". A dialect, slang or casual word keeps its own dictionary form, never the standard word ${casual}. A word or set phrase with its own entry is already the base form (interesting, used to, お疲れ様でした), and so is a whole sentence: null. Keep the negative when the meaning needs it (can't stand → null, "참을 수 없다"; つまらない → null), drop it when it only negates (気にしない → 気にする).
- "pos": one of noun, verb, adjective, adverb, phrase, idiom, other. "kind": word, phrase or idiom.
- ${reading}
- "cefr": your estimate of its level in this meaning.
- "grammar": for nouns in languages with gender "gender" (m/f/n) and "article" (the gender the noun has in your "meaning"); zh nouns "measure_word"; ja verbs "verb_class" (godan/ichidan/irregular); other keys null.
- "tip": one short ${native} sentence if it helps, otherwise null. In Korean always 해요체 (~해요, ~예요, ~하세요), never ending in ~다, ~니다 or a noun.${TAG_RULES}
- If it is not ${lang} or only random letters, set "meaning" to an empty string. It does not have to appear in the SENTENCE.`;
}

export function buildUserText(i: DefineInput): string {
  return `EXPRESSION: ${i.expression}\nSENTENCE: ${i.sentence ?? "(none)"}${
    i.meaning ? `\nMEANING: ${i.meaning}` : ""
  }`;
}

export const SCHEMA = {
  type: "object",
  properties: {
    expression: { type: "string" },
    // 기본형을 먼저 정해야 뜻이 활용형에 끌려가지 않는다
    base_form: nullable({ type: "string" }),
    meaning: { type: "string" },
    pos: { type: "string", enum: ["noun", "verb", "adjective", "adverb", "phrase", "idiom", "other"] },
    kind: { type: "string", enum: ["word", "phrase", "idiom"] },
    reading: nullable({ type: "string" }),
    cefr: { type: "string", enum: ["A1", "A2", "B1", "B2", "C1", "C2"] },
    grammar: {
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
    },
    tip: nullable({ type: "string" }),
    ...TAG_SCHEMA,
  },
  required: [
    "expression",
    "base_form",
    "meaning",
    "pos",
    "kind",
    "reading",
    "cefr",
    "grammar",
    "tip",
    "topic",
    "slang",
  ],
  additionalProperties: false,
};
