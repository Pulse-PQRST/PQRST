// 직접 입력 뜻 만들기 v5 (effort low) — 후보에 없는 표현을 넣으면 뜻 하나를 채운다
//   추출 프롬프트의 뜻 모양(cefr·grammar·reading·tip)을 그대로 써서 저장 경로가 같다
//   v2에서 바뀐 것: 기본 태그도 제안한다
//   v3에서 바뀐 것: 사용자가 뜻을 적었으면(뜻 추가) 그 뜻으로 나머지를 채운다. 뜻이 없으면 v2와 같다
//   v4에서 바뀐 것: 오타를 바로잡은 expression을 돌려준다. 전에는 뜻이나 팁에 '~의 오타'라고 적었다
//   v5에서 바뀐 것: 검토에서 표현을 고친 것이면(original) 그 표현이 문장에 어떤 꼴로 있는지도 받는다(in_sentence). 아니면 v4와 같다
import { nullable } from "../anthropic.ts";
import { LANG_NAMES, TAG_RULES, TAG_SCHEMA } from "./common.ts";

export const PROMPT_VERSION = "define-v5";

export interface DefineInput {
  targetLang: string;
  nativeLang: string;
  level: string;
  expression: string;
  sentence: string | null;
  /** 사용자가 적은 뜻 (뜻 추가). 없으면 null */
  meaning: string | null;
  /** 검토에서 표현을 고쳤을 때, 고치기 전에 문장에서 뽑은 글자. 아니면 null */
  original: string | null;
}

export function buildSystem(i: DefineInput): string {
  const lang = LANG_NAMES[i.targetLang] ?? i.targetLang;
  const native = LANG_NAMES[i.nativeLang] ?? i.nativeLang;
  const reading = i.targetLang === "ja"
    ? `"reading": the reading in hiragana.`
    : i.targetLang === "zh"
    ? `"reading": Hanyu Pinyin with tone marks, syllables separated by spaces.`
    : `"reading": null.`;
  return `A ${native}-speaking learner of ${lang} (CEFR ${i.level}) wants to save the ${lang} expression below.
${
    i.meaning
      ? `The learner already wrote the MEANING. Copy it as "meaning" and fill in the other fields for the expression in that meaning.`
      : `Give the one meaning it has in the sentence (or its most common meaning if there is no sentence), in ${native}, short like a dictionary gloss.`
  }
${
    i.original
      ? `- "expression": copy EXPRESSION. The app had picked ORIGINAL from the SENTENCE and the learner corrected it to EXPRESSION; their choice is final.
- "in_sentence": how EXPRESSION is written in the SENTENCE. If ORIGINAL is a correct form of EXPRESSION, copy ORIGINAL (EXPRESSION tener, ORIGINAL tuvieron → tuvieron). If ORIGINAL is that form misspelled, give the same form in its correct spelling (tener, tubieron → tuvieron; receive, recieve → receive). If EXPRESSION is made of other or more words of the SENTENCE, copy those words exactly. If the SENTENCE does not have it, "".`
      : `- "expression": EXPRESSION copied, or, if the learner misspelled it, the word they meant in its correct spelling with its accents (recieve → receive, corazon → corazón, brake the ice → break the ice, こんにちわ → こんにちは). Fill in the other fields as if they had typed it correctly, and never mention the mistake in "meaning" or "tip". Slang, abbreviations, deliberate spellings (thicc, gonna), regional spellings (colour) and rare words are not mistakes. If what they typed is itself a word, or stands in the SENTENCE, copy it.`
  }
- "base_form": the dictionary form, or null if the same as "expression".
- "pos": one of noun, verb, adjective, adverb, phrase, idiom, other. "kind": word, phrase or idiom.
- ${reading}
- "cefr": your estimate of its level in this meaning.
- "grammar": for nouns in languages with gender "gender" (m/f/n) and "article"; zh nouns "measure_word"; ja verbs "verb_class" (godan/ichidan/irregular); other keys null.
- "tip": one short ${native} note if it helps, otherwise null.${TAG_RULES}
- If it is not ${lang} or not a real expression, set "meaning" to an empty string.`;
}

export function buildUserText(i: DefineInput): string {
  return `EXPRESSION: ${i.expression}\nSENTENCE: ${i.sentence ?? "(none)"}${
    i.original ? `\nORIGINAL: ${i.original}` : ""
  }${i.meaning ? `\nMEANING: ${i.meaning}` : ""}`;
}

export const SCHEMA = {
  type: "object",
  properties: {
    expression: { type: "string" },
    meaning: { type: "string" },
    base_form: nullable({ type: "string" }),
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
    "meaning",
    "base_form",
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

/** 표현을 고친 것이면 문장 속 꼴도 받는다 */
export const schemaFor = (i: Pick<DefineInput, "original">) =>
  i.original
    ? {
      ...SCHEMA,
      properties: { ...SCHEMA.properties, in_sentence: { type: "string" } },
      required: [...SCHEMA.required, "in_sentence"],
    }
    : SCHEMA;
