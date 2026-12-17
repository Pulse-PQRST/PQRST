import { deepStrictEqual as assertEquals, ok as assert, throws } from "node:assert";
import {
  buildPayload,
  buildQuizItems,
  type CandidateRow,
  ConfirmError,
  defaultSelection,
  parseSelections,
} from "./confirm.ts";
import { acceptedWithReading, blankOut, looseKey, ngrams, normalizeExpression } from "./text.ts";
import { emptyCardRow, Rating, review } from "./fsrs.ts";
import { callClaude } from "./anthropic.ts";
import { cleanOutput, SCHEMA } from "./prompts/extract_v2.ts";
import { buildAiRows } from "./quiz_items.ts";
import * as qi from "./prompts/quiz_items_v1.ts";

const capture = { id: "cap", user_id: "u", lang: "es", source: "share_text", source_app: "Safari" };
const cand: CandidateRow = {
  id: "cand-1",
  expression: "quedé en blanco",
  base_form: "quedarse en blanco",
  kind: "idiom",
  pos: "phrase",
  context_sentence: "Ayer me quedé en blanco en el examen.",
  context_translation: "어제 시험에서 머리가 하얘졌다.",
  context_truncated: false,
  senses: [
    {
      meaning: "머리가 하얘지다",
      cefr: "B1",
      grammar: {},
      tip: "quedarse + 형용사",
      in_context: true,
      matched_sense_id: null,
    },
    { meaning: "백지로 남다", cefr: "B2", grammar: {}, in_context: false, matched_sense_id: null },
  ],
  state: "pending",
};

Deno.test("normalizeExpression matches DB rule (accents kept, NFC)", () => {
  assertEquals(normalizeExpression("  PAPÁ  "), "papá");
  assertEquals(normalizeExpression("papá"), "papá");
  assertEquals(normalizeExpression("Me  quedé\ten blanco"), "me quedé en blanco");
});

Deno.test("ngrams 1..4, punctuation split", () => {
  const g = ngrams("¿Me pasas la papa, papá?");
  assert(g.includes("papá"));
  assert(g.includes("me pasas la papa"));
  assert(!g.some((x) => x.includes("?") || x.includes(",")));
});

Deno.test("looseKey ignores accents/case/spaces/punct; blankOut finds expression", () => {
  assertEquals(looseKey("Papá  "), looseKey("papa"));
  assertEquals(looseKey("a lo mejor"), looseKey("alomejor"));
  assertEquals(blankOut("Ayer me Quedé en blanco.", "quedé en blanco"), {
    text: "Ayer me ___.",
    answer: "Quedé en blanco",
  });
  assertEquals(blankOut("Nada aquí", "blanco"), null);
});

Deno.test("parseSelections validates and trims", () => {
  const s = parseSelections({
    items: [{ candidate_id: "cand-1", expression: " x ", senses: [{ meaning: " m ", index: 0 }] }],
  });
  assertEquals(s[0].expression, "x");
  assertEquals(s[0].senses[0], { meaning: "m", index: 0, matched_sense_id: null, details: null });
  const d = parseSelections({
    items: [{
      expression: "走",
      senses: [{ meaning: "가다", details: { reading: "zǒu", cefr: "HSK1", grammar: { measure_word: "", x: 1 } } }],
    }],
  });
  assertEquals(d[0].senses[0].details, { reading: "zǒu", cefr: null, grammar: {}, tip: null, pos: null });
  throws(() => parseSelections({ items: [{ expression: "x", senses: [] }] }), ConfirmError);
  throws(() => parseSelections({}), ConfirmError);
});

Deno.test("quiz items at save: flashcard + cloze_saved + compose_saved only (AI items come later, #28)", () => {
  const items = buildQuizItems(
    "quedé en blanco",
    "quedarse en blanco",
    "머리가 하얘지다",
    {},
    null,
    cand.context_sentence,
  );
  assertEquals(items.map((i) => i.type), ["flashcard", "cloze_saved", "compose_saved"]);
  assertEquals(items[1].prompt.sentence, "Ayer me ___ en el examen.");
  assertEquals(items[1].accepted_answers, ["quedé en blanco"]);
  assert(items[1].uses_context && !items[0].uses_context);
  assert(!("translation" in items[1].prompt), "no translation given → none stored");
  // 문장 번역이 있으면 빈칸 문제 prompt에 같이 (퀴즈 빈칸 아래 보조 글, 12/17)
  const withTr = buildQuizItems("papel", "papel", "역할", {}, null, "Jugó un papel.", false, "역할을 했다.");
  assertEquals(withTr[1].prompt.translation, "역할을 했다.");
  // 문맥 없는 직접 입력: 플래시카드만. 관사는 grammar.article
  assertEquals(buildQuizItems("x", "x", "뜻", { article: "el" }, null, null).map((i) => i.type), ["flashcard"]);
  assertEquals(buildQuizItems("x", "x", "뜻", { article: "el" }, null, null)[0].prompt.front, "el x");
  // 잘린 문장: 플래시카드만 (힌트로는 보여줌)
  const tr = buildQuizItems("capital", "capital", "수도", {}, null, "…la capital del", true);
  assertEquals(tr.map((i) => i.type), ["flashcard"]);
  assertEquals(tr[0].prompt.hint, "…la capital del");
});

Deno.test("ja: reading goes into flashcard and cloze accepted answers only for the same form", () => {
  const items = buildQuizItems("食べる", "食べる", "먹다", {}, "たべる", "毎日パンを食べる。");
  assertEquals(items[0].prompt.reading, "たべる");
  assertEquals(items[1].accepted_answers, ["食べる", "たべる"]);
  // 활용형(食べた)은 읽기와 안 맞으니 넣지 않음 — 저장한 표현이 활용형이어도 (기본형 食べる)
  assertEquals(acceptedWithReading("食べた", ["食べる"], "たべる"), ["食べた"]);
  const inflected = buildQuizItems("食べた", "食べる", "먹다", {}, "たべる", "昨日寿司を食べた。");
  assertEquals(inflected[1].accepted_answers, ["食べた"]);
});

Deno.test("buildPayload: new sense gets a·b·d items + grammar/tip/translation; matched sense gets Again resave", () => {
  const card = { id: "card-1", ...emptyCardRow(new Date("2026-12-01T00:00:00Z")) };
  const good = review(card, Rating.Good, new Date("2026-12-01T00:00:00Z")).card;
  const sels = [
    defaultSelection(cand),
    {
      candidate_id: null,
      expression: "blanco",
      senses: [{ meaning: "하얀", matched_sense_id: "sense-old" }],
    },
  ];
  const p = buildPayload(capture, sels, new Map([[cand.id, cand]]), new Map([["sense-old", { ...card, ...good }]]), {
    markReviewed: true,
    now: new Date("2026-12-05T00:00:00Z"),
  });
  assertEquals(p.discard_others, true);
  assertEquals(p.items[0].senses.length, 1, "default selection = in-context sense only");
  assertEquals(p.items[0].senses[0].quiz_items.length, 3);
  assertEquals(p.items[0].senses[0].resave, null);
  assertEquals(p.items[0].kind, "idiom");
  assertEquals(p.items[0].translation, "어제 시험에서 머리가 하얘졌다.");
  assertEquals([p.items[0].senses[0].cefr_level, p.items[0].senses[0].tip], ["B1", "quedarse + 형용사"]);
  assert(p.items[1].manual);
  const rs = p.items[1].senses[0].resave!;
  assertEquals(rs.card_id, "card-1");
  assertEquals(rs.log.rating, Rating.Again);
  assert((rs.card.lapses as number) >= 0 && new Date(rs.card.due as string) > new Date("2026-12-05T00:00:00Z"));
});

Deno.test("buildPayload: the other (not in-context) sense gets no sentence-based items (#23 ②)", () => {
  const sel = {
    candidate_id: cand.id,
    expression: cand.expression,
    base_form: cand.base_form,
    context_sentence: cand.context_sentence,
    senses: [
      { meaning: cand.senses[0].meaning, index: 0, matched_sense_id: null },
      { meaning: cand.senses[1].meaning, index: 1, matched_sense_id: null },
    ],
  };
  const p = buildPayload(capture, [sel], new Map([[cand.id, cand]]), new Map(), { markReviewed: true });
  const [inCtx, other] = p.items[0].senses;
  assertEquals([inCtx.in_context, other.in_context], [true, false]);
  assert(inCtx.quiz_items.some((q) => q.uses_context), "in-context sense keeps cloze_saved");
  assert(!other.quiz_items.some((q) => q.uses_context), "other sense: no saved-context items");
  assertEquals(other.quiz_items.find((q) => q.type === "flashcard")?.prompt.hint, null, "no source sentence as hint");
});

Deno.test("buildPayload: edited meaning drops the AI tip; edited sentence drops translation/truncation", () => {
  const sel = {
    candidate_id: cand.id,
    expression: cand.expression,
    base_form: cand.base_form,
    context_sentence: "Me quedé en blanco.",
    senses: [{ meaning: "말문이 막히다", index: 0, matched_sense_id: null }],
    edited: true,
  };
  const p = buildPayload(capture, [sel], new Map([[cand.id, { ...cand, context_truncated: true }]]), new Map(), {
    markReviewed: true,
  });
  assertEquals(p.items[0].senses[0].tip, null);
  assertEquals(p.items[0].translation, null);
  assertEquals(p.items[0].is_truncated, false);
  assertEquals(p.items[0].senses[0].cefr_level, "B1");
});

Deno.test("manual item uses define details (reading, cefr, grammar)", () => {
  const p = buildPayload(
    { ...capture, lang: "zh" },
    [{
      candidate_id: null,
      expression: "走",
      context_sentence: "我们走吧。",
      senses: [{ meaning: "가다", details: { reading: "zǒu", cefr: "A1", grammar: {}, tip: null, pos: "verb" } }],
    }],
    new Map(),
    new Map(),
    { markReviewed: true },
  );
  const s = p.items[0].senses[0];
  assertEquals([s.reading, s.cefr_level, s.pos], ["zǒu", "A1", "verb"]);
  assertEquals(s.quiz_items[1].accepted_answers, ["走", "zǒu"]);
});

Deno.test("first AI items (#28): rows per sense, reading accepted, unknown keys ignored", () => {
  const senses = [
    { sense_id: "s-a", expression: "食べる", surface: "食べた", meaning: "먹다", reading: "たべる", context: null },
    { sense_id: "s-b", expression: "papel", surface: "papel", meaning: "역할", reading: null, context: "x" },
  ];
  const out = qi.cleanOutput({
    items: [
      {
        key: "s0",
        example: { sentence: "パンを食べる。", translation: "빵을 먹는다." },
        cloze: { sentence: "毎朝パンを___。", answer: "食べる", accepted_answers: [], translation: "…" },
        compose: { prompt: "아침 식사", model_answer: "朝ご飯を食べる。" },
      },
      {
        key: "s1",
        example: { sentence: "", translation: "" },
        cloze: { sentence: "no blank", answer: "papel", accepted_answers: [], translation: "" },
        compose: { prompt: "역할", model_answer: "Tiene un papel clave." },
      },
      { key: "s7", example: null, cloze: null, compose: null },
    ],
  }, new Set(["s0", "s1"]));
  const { rows, examples } = buildAiRows(senses, out);
  assertEquals(rows.map((r) => [r.sense_id, r.type]), [["s-a", "cloze_ai"], ["s-a", "compose_ai"], [
    "s-b",
    "compose_ai",
  ]]);
  assertEquals(rows[0].accepted_answers, ["食べる", "たべる"]);
  assertEquals(examples, [{ sense_id: "s-a", example: { sentence: "パンを食べる。", translation: "빵을 먹는다." } }]);
});

Deno.test("buildPayload rejects unknown candidate", () => {
  throws(
    () =>
      buildPayload(
        capture,
        [{ candidate_id: "nope", expression: "x", senses: [{ meaning: "m" }] }],
        new Map(),
        new Map(),
        { markReviewed: true },
      ),
    ConfirmError,
  );
});

Deno.test("empty card matches DB defaults (state 0, reps 0)", () => {
  const c = emptyCardRow();
  assertEquals([c.state, c.reps, c.lapses, c.stability, c.difficulty, c.learning_steps], [0, 0, 0, 0, 0, 0]);
});

Deno.test("callClaude sends effort + json schema and parses the text block", async () => {
  let sent: Record<string, unknown> = {};
  const fakeFetch = (async (_url: string, init: RequestInit) => {
    sent = JSON.parse(init.body as string);
    return Response.json({
      model: "claude-haiku-5-5",
      stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "…" }, { type: "text", text: '{"source_text":"x","candidates":[]}' }],
    });
  }) as unknown as typeof fetch;
  const r = await callClaude(
    { system: "s", content: [{ type: "text", text: "t" }], schema: SCHEMA, effort: "high", maxTokens: 100 },
    { key: "k", model: "claude-haiku-5-5", fetchImpl: fakeFetch },
  );
  assertEquals(r.json, { source_text: "x", candidates: [] });
  // deno-lint-ignore no-explicit-any
  const oc = sent.output_config as any;
  assertEquals(oc.effort, "high");
  assertEquals(oc.format.type, "json_schema");
  assertEquals(sent.model, "claude-haiku-5-5");
});

Deno.test("callClaude retries once on 529, then gives up", async () => {
  let n = 0;
  const fakeFetch = (async () => {
    n++;
    return new Response("overloaded", { status: 529 });
  }) as unknown as typeof fetch;
  let code = "";
  try {
    await callClaude(
      { system: "s", content: [], schema: {}, effort: "low", maxTokens: 10 },
      { key: "k", model: "m", fetchImpl: fakeFetch },
    );
  } catch (e) {
    code = (e as { code: string }).code;
  }
  assertEquals([n, code], [2, "http_529"]);
});

Deno.test("cleanOutput caps to 8, dedupes by base form, never recommended+easy", () => {
  const many = Array.from({ length: 12 }, (_, i) => ({
    context_id: "c1",
    expression: `w${i % 10}`,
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
  const out = cleanOutput({
    source_text: "",
    contexts: [{ id: "c1", text: "s", translation: "t", is_truncated: false }],
    candidates: many,
  }, new Set());
  assertEquals(out.candidates.length, 8);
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
    new Set(),
    "ja",
  );
  assertEquals(ja.candidates.map((c) => c.senses[0].reading), ["ゆっくり", null, "じょうず"]);
  assertEquals(ja.warnings, ["missing_reading:行く"]);
  assertEquals(ja.candidates[2].senses[0].tip, null, "easy word: no tip");
  const es = cleanOutput(
    {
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
    new Set(),
    "es",
  );
  assertEquals(es.candidates[0].senses[0].reading, null);
});
