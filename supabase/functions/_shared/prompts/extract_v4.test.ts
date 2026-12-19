// 추출 출력 검사(extract_v4 cleanOutput): 개수 제한, 중복, 추천·쉬운 단어, ja·zh 읽기
//   deno test --config capture/deno.json _shared/
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import { cleanOutput, MAX_CANDIDATES } from "./extract_v4.ts";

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
