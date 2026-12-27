// 추출 출력 검사(extract_v8 cleanOutput): 개수 제한, 중복, 추천·쉬운 단어, ja·zh 읽기
//   deno test --config capture/deno.json _shared/
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import { buildSystem, cleanOutput, MAX_CANDIDATES, SUPPORTED_LANGS } from "./extract_v8.ts";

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
});

Deno.test("cleanOutput: a misspelled word in a sentence is corrected in the saved sentence too", () => {
  const run = (text: string, list: Record<string, unknown>[], lang = "en") =>
    cleanOutput(
      {
        language: lang,
        source_text: text,
        contexts: [{ id: "c1", text, translation: "번역", is_truncated: false }],
        candidates: list.map((c) => ({
          context_id: "c1",
          base_form: null,
          kind: "word",
          pos: "verb",
          recommended: true,
          is_easy: false,
          senses: [{ meaning: "뜻", reading: null, cefr: "B1", grammar: {}, tip: null, in_context: true }],
          ...c,
        })),
      },
      new Map(),
      lang,
    );
  const brief = (o: ReturnType<typeof run>) =>
    o.candidates.map((c) => [c.expression, c.base_form, c.context_sentence, c.context_translation]);

  assertEquals(brief(run("Did you recieve it?", [{ expression: "recieve", corrected: "receive" }])), [
    ["receive", null, "Did you receive it?", "번역"],
  ]);
  // 활용형은 활용형으로, 기본형은 그대로. 같은 문장에서 나온 다른 후보도 고친 문장을 쓴다
  assertEquals(
    brief(run("Ellos tubieron suerte.", [
      { expression: "suerte" },
      { expression: "tubieron", corrected: "tuvieron", base_form: "tener" },
    ], "es")),
    [
      ["suerte", null, "Ellos tuvieron suerte.", "번역"],
      ["tuvieron", "tener", "Ellos tuvieron suerte.", "번역"],
    ],
  );
  // 틀린 철자를 기본형이라고 해도 쓰지 않는다. 문장 첫머리의 대문자는 문장에만 남는다
  assertEquals(brief(run("Recieve it.", [{ expression: "Recieve", corrected: "receive", base_form: "recieve" }])), [
    ["receive", null, "Receive it.", "번역"],
  ]);
  // 고치지 않은 후보는 전과 같다 (정상 활용형, corrected가 없는 MCP)
  assertEquals(
    brief(run("Ellos tuvieron suerte.", [{ expression: "tuvieron", corrected: null, base_form: "tener" }], "es")),
    [["tuvieron", "tener", "Ellos tuvieron suerte.", "번역"]],
  );
  // 다른 말로 바꿨거나 문장에 없는 말이면 무시한다
  const other = run("A big house.", [{ expression: "big", corrected: "large" }, {
    expression: "hous",
    corrected: "house",
  }]);
  assertEquals(other.candidates.map((c) => c.expression), ["big", "hous"]);
  assertEquals(other.candidates[0].context_sentence, "A big house.");
  assertEquals(other.warnings, ["correction_ignored:big>large", "correction_ignored:hous>house"]);
});
