// 추출 출력 검사(extract_v14 cleanOutput): 개수 제한, 중복, 추천·쉬운 단어, ja·zh 읽기
//   deno test --config capture/deno.json _shared/
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import { buildSystem as buildDefineSystem } from "./define_v9.ts";
import {
  buildSystem,
  buildUserText,
  cleanOutput,
  isCapitalized,
  MAX_CANDIDATES,
  SUPPORTED_LANGS,
} from "./extract_v14.ts";

Deno.test("cleanOutput caps to MAX_CANDIDATES (20), dedupes by base form, never recommended+easy", () => {
  const many = Array.from({ length: 30 }, (_, i) => ({
    context_id: "c1",
    expression: `w${i % 25}`,
    base_form: null,
    kind: "word",
    pos: "noun",
    recommended: true,
    is_easy: true,
    senses: [{
      meaning: "m",
      reading: null,
      cefr: "B1",
      grammar: { article: "el" },
      tip: null,
      in_context: false,
      matched_sense_id: null,
    }],
  }));
  const out = cleanOutput(
    {
      language: "es",
      source_text: "",
      contexts: [{ id: "c1", text: "s", translation: "t", is_truncated: false }],
      candidates: many,
    },
    new Map(),
    "es",
  );
  assertEquals(MAX_CANDIDATES, 20);
  assertEquals(out.candidates.length, MAX_CANDIDATES);
  assert(out.candidates.every((c) => c.recommended && !c.is_easy && c.senses[0].in_context));
  assertEquals(out.candidates[0].senses[0].grammar, { article: "el" });
});

Deno.test("cleanOutput ja/zh: reading required — kana word filled, missing kanji reading warned; other langs reading null", () => {
  const ctx = [{ id: "c1", text: "s", translation: "t", is_truncated: false }];
  const sns = (
    reading: string | null,
  ) => [{ meaning: "m", reading, cefr: "A1", grammar: {}, tip: "x", in_context: true, matched_sense_id: null }];
  const ja = cleanOutput(
    {
      language: "ja",
      contexts: ctx,
      candidates: [
        {
          context_id: "c1",
          expression: "ゆっくり",
          base_form: null,
          kind: "word",
          pos: "adverb",
          recommended: true,
          is_easy: false,
          senses: sns(null),
        },
        {
          context_id: "c1",
          expression: "行く",
          base_form: null,
          kind: "word",
          pos: "verb",
          recommended: true,
          is_easy: false,
          senses: sns(null),
        },
        {
          context_id: "c1",
          expression: "上手",
          base_form: null,
          kind: "word",
          pos: "adjective",
          recommended: false,
          is_easy: true,
          senses: sns("じょうず"),
        },
      ],
    },
    new Map(),
    "ja",
  );
  assertEquals(ja.candidates.map((c) => c.senses[0].reading), ["ゆっくり", null, "じょうず"]);
  assertEquals(ja.warnings, ["missing_reading:行く"]);
  assertEquals(ja.candidates[2].senses[0].tip, null, "easy word: no tip");
  const es = cleanOutput(
    {
      language: "es",
      contexts: ctx,
      candidates: [{
        context_id: "c1",
        expression: "papel",
        base_form: null,
        kind: "word",
        pos: "noun",
        recommended: true,
        is_easy: false,
        senses: sns("pa-pel"),
      }],
    },
    new Map(),
    "es",
  );
  assertEquals(es.candidates[0].senses[0].reading, null);
});

Deno.test("cleanOutput: lone word input — no contexts, context_id '' → no sentence, no warning", () => {
  const out = cleanOutput(
    {
      language: "en",
      source_text: "sycophantic",
      contexts: [],
      candidates: [{
        context_id: "",
        expression: "Sycophantic",
        proper_noun: false,
        base_form: null,
        kind: "word",
        pos: "adjective",
        recommended: true,
        is_easy: false,
        senses: [{
          meaning: "아첨하는",
          reading: null,
          cefr: "C2",
          grammar: {},
          tip: null,
          in_context: true,
          matched_sense_id: null,
        }],
      }],
    },
    new Map(),
    "en",
  );
  assertEquals(out.candidates[0].expression, "sycophantic");
  assertEquals(out.candidates[0].context_sentence, null);
  assertEquals(out.warnings, []);
});

Deno.test("fr: supported language — noun keeps gender, article, plural; reading null; L'eau → l'eau", () => {
  assertEquals([...SUPPORTED_LANGS], ["en", "es", "fr", "ja", "zh"]);
  const grammar = { gender: "f", article: "l'", plural: "eaux" };
  const out = cleanOutput(
    {
      language: "fr",
      source_text: "L'eau est froide.",
      contexts: [{ id: "c1", text: "L'eau est froide.", translation: "물이 차갑다.", is_truncated: false }],
      candidates: ["Eau", "L'eau de vie"].map((expression) => ({
        context_id: "c1",
        expression,
        proper_noun: false,
        base_form: null,
        kind: "word",
        pos: "noun",
        recommended: true,
        is_easy: false,
        senses: [{
          meaning: "물",
          reading: "o",
          cefr: "A1",
          grammar: { ...grammar, verb_class: null, adj_class: null, measure_word: null },
          tip: null,
          in_context: true,
          matched_sense_id: null,
        }],
      })),
    },
    new Map(),
    "en",
  );
  assertEquals(out.language, "fr");
  assertEquals(out.warnings, []);
  assertEquals(out.candidates.map((c) => c.expression), ["eau", "l'eau de vie"]);
  assertEquals(out.candidates[0].senses[0].grammar, grammar);
  assertEquals(out.candidates[0].senses[0].reading, null);
});

Deno.test("prompt lists every supported language", () => {
  const system = buildSystem({
    targetLang: "fr",
    nativeLang: "ko",
    levels: { fr: "A2" },
    text: "x",
    hasImage: false,
    existing: [],
  });
  assert(system.includes(`(${SUPPORTED_LANGS.join(", ")})`));
  assert(system.includes("French (fr) at CEFR A2"));
});

Deno.test("cleanOutput: expressions from all-caps text are lower-cased, names and acronyms are kept", () => {
  const forms = (texts: string[], list: [string, string | null, boolean?][]) =>
    cleanOutput(
      {
        language: "en",
        contexts: texts.map((text, i) => ({ id: `c${i + 1}`, text, translation: null, is_truncated: false })),
        candidates: list.map(([expression, base_form, proper_noun = false]) => ({
          context_id: "c1",
          expression,
          base_form,
          proper_noun,
          kind: "word",
          pos: "noun",
          recommended: true,
          is_easy: false,
          senses: [{ meaning: "뜻", in_context: true }],
        })),
      },
      new Map(),
      "en",
    ).candidates.map((c) => [c.expression, c.base_form]);

  assertEquals(forms(["THIS IS NOT A DRILL, SAYS NASA."], [["DRILL", null], ["NASA", null, true]]), [
    ["drill", null],
    ["NASA", null],
  ]);
  // 짧은 문장은 글 전체가 대문자일 때
  assertEquals(forms(["NO WAY!", "YOU FORGOT THE KIDS."], [["NO WAY", null]]), [["no way", null]]);
  assertEquals(forms(["I MADE UP MY MIND TODAY."], [["MADE UP MY MIND", "MAKE UP ONE'S MIND"]]), [
    ["made up my mind", "make up one's mind"],
  ]);
  assertEquals(forms(["IF I MAY, I SAID SO."], [["IF I MAY", null]]), [["if I may", null]]);
  // 보통 글 속의 약어는 그대로
  assertEquals(forms(["Send it ASAP please."], [["ASAP", null]]), [["ASAP", null]]);
  assertEquals(forms(["TV"], [["TV", null]]), [["TV", null]]);
  assertEquals(forms(["T&Cs APPLY."], [["T&Cs", null]]), [["T&Cs", null]]);
  assertEquals(forms(["Wi-Fi is down."], [["Wi-Fi", null]]), [["Wi-Fi", null]]);
  assertEquals(forms(["Hang in there, Rachel."], [["Hang in there", null]]), [["hang in there", null]]);
});

Deno.test("모국어로 쓰라는 말이 입력 바로 앞에도 있다 (단어만 보내면 뜻이 다른 언어로 나오던 것)", () => {
  const text = buildUserText({
    targetLang: "ja",
    nativeLang: "ko",
    levels: { en: "B1", ja: "A2" },
    text: "glasses",
    hasImage: false,
    existing: [],
  });
  assert(text.endsWith("Write every meaning, tip and translation in Korean.\n\nINPUT\nglasses"));
});

Deno.test("20개가 넘으면 학습자의 레벨에 가까운 것을 남기라고 한다 (입문자에게 어려운 단어만 남던 것)", () => {
  const input = { targetLang: "en", nativeLang: "ko", levels: { en: "A1" }, text: "x", hasImage: false, existing: [] };
  const prompt = buildSystem(input);
  assert(prompt.includes(`At most ${MAX_CANDIDATES}.`));
  assert(prompt.includes("keep the ones closest to the learner's level"));
  assert(!prompt.includes("drop the easiest"));
});

Deno.test("v11: 팁은 해요체로 쓰라고 한다 (직접 입력도 같음)", () => {
  const extract = buildSystem({
    targetLang: "es",
    nativeLang: "ko",
    levels: { es: "A2" },
    text: "hola",
    hasImage: false,
    existing: [],
  });
  const define = buildDefineSystem({
    targetLang: "es",
    nativeLang: "ko",
    level: "A2",
    expression: "darse prisa",
    sentence: null,
    meaning: null,
  });
  for (const prompt of [extract, define]) {
    assert(prompt.includes("In Korean always 해요체") || prompt.includes("in Korean always 해요체"));
  }
});

Deno.test("isCapitalized: a capital in the middle of a sentence belongs to the word", () => {
  assertEquals(isCapitalized("Friday", "See you on Friday!"), true);
  assertEquals(isCapitalized("French class", "The French class starts soon."), true);
  assertEquals(isCapitalized("Ostensibly", "Ostensibly, he agreed."), false);
  assertEquals(isCapitalized("Coffee", "How to Make Coffee at Home"), false);
  assertEquals(isCapitalized("Nobody", "He left. Nobody knew."), false);
  assertEquals(isCapitalized("Coffee", "The Best Coffee Shop in Town"), false); // 제목
  assertEquals(isCapitalized("friday", "see you on friday"), false);
  assertEquals(isCapitalized("SO", "I am SO tired today."), false); // 강조
});

Deno.test("cleanOutput: a day or month keeps its capital even when the model lowers it", () => {
  const form = (expression: string, base_form: string | null, text: string) => {
    const c = cleanOutput(
      {
        language: "en",
        contexts: [{ id: "c1", text, translation: null, is_truncated: false }],
        candidates: [{ context_id: "c1", expression, base_form, senses: [{ meaning: "뜻", in_context: true }] }],
      },
      new Map(),
      "en",
    ).candidates[0];
    return [c.expression, c.base_form];
  };
  assertEquals(form("friday", null, "See you on Friday!"), ["Friday", null]);
  assertEquals(form("Friday", "friday", "See you on Friday!"), ["Friday", null]);
  assertEquals(form("Ostensibly", null, "Ostensibly, he agreed."), ["ostensibly", null]);
  // 강조하거나 버튼 이름이라서 대문자인 것은 낱말의 대문자가 아니다
  assertEquals(form("so", null, "I am SO tired today."), ["so", null]);
  assertEquals(form("SO", "so", "I am SO tired today."), ["SO", "so"]);
  assertEquals(form("turn off", null, "Please Turn Off your phone now."), ["turn off", null]);
  assertEquals(form("Turn Off", "turn off", "Please Turn Off your phone now.")[1], "turn off");
  assertEquals(form("get lost", null, "She said, Get lost and left the room."), ["get lost", null]);
});

Deno.test("an idiom gets back the it its base form lost; a phrasal verb does not; glosses of the other language are dropped", () => {
  const run = (language: string, expression: string, base_form: string | null, kind: string, meanings: string[]) =>
    cleanOutput(
      {
        language,
        source_text: "",
        contexts: [{ id: "c1", text: expression, translation: "t", is_truncated: false }],
        candidates: [{
          context_id: "c1",
          expression,
          base_form,
          kind,
          pos: "verb",
          recommended: true,
          is_easy: false,
          senses: meanings.map((meaning, i) => ({
            meaning,
            reading: "x",
            cefr: "B1",
            grammar: {},
            in_context: i === 0,
          })),
        }],
      },
      new Map(),
      language,
    ).candidates[0];
  const base = (e: string, b: string, kind = "idiom") => run("en", e, b, kind, ["m"]).base_form;
  assertEquals(base("got it off her chest", "get off one's chest"), "get it off one's chest");
  assertEquals(base("knock it off", "knock off"), null, "the same as the expression");
  assertEquals(base("switch it off", "switch off", "phrase"), "switch off");
  assertEquals(base("nailed it", "nail it"), "nail it");
  const glosses = (lang: string, e: string, m: string[]) => run(lang, e, null, "word", m).senses.map((s) => s.meaning);
  assertEquals(glosses("zh", "手纸", ["화장지", "편지"]), ["화장지"]);
  assertEquals(glosses("ja", "手紙", ["편지"]), ["편지"]);
  assertEquals(glosses("zh", "手纸", ["편지"]), ["편지"], "the meaning in the sentence is never dropped");
  assertEquals(glosses("zh", "老", ["늘", "늙은"]), ["늘", "늙은"]);
});
