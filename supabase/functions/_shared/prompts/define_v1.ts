// 직접 입력 뜻 만들기 v1 (effort low) — 5-4에서 후보에 없는 표현을 넣으면 뜻 하나를 채운다 (plan.md §12-H #19)
//   extract_v2의 뜻 모양(cefr·grammar·reading·tip)을 그대로 써서 저장 경로가 같다
import { nullable } from "../anthropic.ts";
import { LANG_NAMES } from "./extract_v1.ts";

export const PROMPT_VERSION = "define-v1";

export interface DefineInput {
  targetLang: string;
  nativeLang: string;
  level: string;
  expression: string;
  sentence: string | null;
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
Give the one meaning it has in the sentence (or its most common meaning if there is no sentence), in ${native}, short like a dictionary gloss.
- "base_form": the dictionary form, or null if the same as the expression.
- "pos": one of noun, verb, adjective, adverb, phrase, idiom, other. "kind": word, phrase or idiom.
- ${reading}
- "cefr": your estimate of its level in this meaning.
- "grammar": for nouns in languages with gender "gender" (m/f/n) and "article"; zh nouns "measure_word"; ja verbs "verb_class" (godan/ichidan/irregular); other keys null.
- "tip": one short ${native} note if it helps, otherwise null.
- If it is not ${lang} or not a real expression, set "meaning" to an empty string.`;
}

export function buildUserText(i: DefineInput): string {
  return `EXPRESSION: ${i.expression}\nSENTENCE: ${i.sentence ?? "(none)"}`;
}

export const SCHEMA = {
  type: "object",
  properties: {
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
  },
  required: ["meaning", "base_form", "pos", "kind", "reading", "cefr", "grammar", "tip"],
  additionalProperties: false,
};
