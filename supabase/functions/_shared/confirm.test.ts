import { deepStrictEqual as assertEquals, ok as assert, throws } from "node:assert";
import {
  buildPayload,
  buildQuizItems,
  type CandidateRow,
  ConfirmError,
  defaultSelection,
  parseSelections,
} from "./confirm.ts";
import { blankOut, looseKey, ngrams, normalizeExpression } from "./text.ts";
import { emptyCardRow, Rating, review } from "./fsrs.ts";
import { callClaude } from "./anthropic.ts";
import { cleanOutput, SCHEMA } from "./prompts/extract_v1.ts";

const capture = { id: "cap", user_id: "u", lang: "es", source: "share_text", source_app: "Safari" };
const cand: CandidateRow = {
  id: "cand-1",
  expression: "quedé en blanco",
  base_form: "quedarse en blanco",
  pos: "phrase",
  cefr_level: "B1",
  article: null,
  context_sentence: "Ayer me quedé en blanco en el examen.",
  senses: [
    { meaning: "머리가 하얘지다", in_context: true, matched_sense_id: null },
    { meaning: "백지로 남다", in_context: false, matched_sense_id: null },
  ],
  quiz_seed: [{
    index: 0,
    cloze: {
      sentence: "Cuando me preguntó, me ___.",
      answer: "quedé en blanco",
      accepted_answers: [],
      translation: "…",
    },
    compose: { prompt: "발표 중 말문이 막힌 상황", model_answer: "Me quedé en blanco." },
  }],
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
  assertEquals(s[0].senses[0], { meaning: "m", index: 0, matched_sense_id: null });
  throws(() => parseSelections({ items: [{ expression: "x", senses: [] }] }), ConfirmError);
  throws(() => parseSelections({}), ConfirmError);
});

Deno.test("quiz items: flashcard + cloze_saved + compose_saved + AI cloze/compose from seed", () => {
  const items = buildQuizItems(
    "quedé en blanco",
    "quedarse en blanco",
    "머리가 하얘지다",
    null,
    cand.context_sentence,
    cand.quiz_seed![0],
  );
  assertEquals(items.map((i) => i.type), ["flashcard", "cloze_saved", "compose_saved", "cloze_ai", "compose_ai"]);
  assertEquals(items[1].prompt.sentence, "Ayer me ___ en el examen.");
  assertEquals(items[1].accepted_answers, ["quedé en blanco"]);
  assert(items[1].uses_context && !items[3].uses_context);
  // 문맥 없는 직접 입력: 플래시카드만
  assertEquals(buildQuizItems("x", "x", "뜻", "el", null, null).map((i) => i.type), ["flashcard"]);
  assertEquals(buildQuizItems("x", "x", "뜻", "el", null, null)[0].prompt.front, "el x");
});

Deno.test("buildPayload: new sense gets seed items; matched sense gets Again resave", () => {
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
  assertEquals(p.items[0].senses[0].quiz_items.length, 5);
  assertEquals(p.items[0].senses[0].resave, null);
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
    expression: `w${i % 10}`,
    base_form: null,
    pos: "noun",
    cefr_level: "B1",
    article: "el",
    recommended: true,
    is_easy: true,
    context_sentence: "",
    senses: [{ meaning: "m", in_context: false, matched_sense_id: null, cloze: null, compose: null }],
  }));
  const out = cleanOutput({ source_text: "", candidates: many }, new Set());
  assertEquals(out.candidates.length, 8);
  assert(out.candidates.every((c) => c.recommended && !c.is_easy && c.senses[0].in_context));
});
