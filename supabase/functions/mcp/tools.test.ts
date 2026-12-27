// MCP 도구 단위 테스트 — DB·Anthropic 없이 가짜 의존성으로
//   deno test --config capture/deno.json mcp/
import { deepStrictEqual as assertEquals, ok as assert, rejects } from "node:assert";
import type { CandidateInsert, FinishPatch, SavedExpression } from "../_shared/analyze.ts";
import type { ClaudeRequest } from "../_shared/anthropic.ts";
import {
  getLearner,
  getTodayReview,
  type Learner,
  reviewText,
  saveExpressions,
  type SaveInput,
  SOURCE_APP,
  toExtractShape,
  type ToolDeps,
  ToolError,
} from "./tools.ts";

const USER = "aaaaaaaa-0000-0000-0000-000000000001";
const CAP = "c0000000-0000-0000-0000-000000000001";
const SAVED_SENSE = "50000000-0000-0000-0000-000000000001";

function fake(opts: { learner?: Learner | null; saved?: SavedExpression[]; matchSense?: string | null } = {}) {
  const calls = {
    captures: [] as Record<string, unknown>[],
    langs: [] as string[],
    candidates: [] as CandidateInsert[],
    finished: [] as FinishPatch[],
    autoConfirm: [] as { ids: string[]; discard: boolean }[],
    claude: [] as ClaudeRequest[],
    review: [] as [string | null, number][],
  };
  const learner = opts.learner === undefined
    ? { native_lang: "ko", target_lang: "es", auto_save: false, languages: [{ lang: "es", level: "B1" }] }
    : opts.learner;
  const deps: ToolDeps = {
    loadLearner: () => Promise.resolve(learner),
    insertCapture: (row) => {
      calls.captures.push(row);
      return Promise.resolve();
    },
    ensureLanguage: (_u, _c, lang) => {
      calls.langs.push(lang);
      return Promise.resolve();
    },
    reviewDue: (lang, limit) => {
      calls.review.push([lang, limit]);
      return Promise.resolve({ lang: lang ?? "es", due_total: 0, due_by_lang: {}, items: [] });
    },
    newId: () => CAP,
    analyze: {
      findSaved: (_u, _l, keys) => Promise.resolve((opts.saved ?? []).filter((e) => keys.includes(e.norm_key))),
      claude: (req) => {
        calls.claude.push(req);
        return Promise.resolve({
          json: { matches: [{ key: "0:0", sense_id: opts.matchSense ?? null }] },
          model: "m",
          usage: {},
          stopReason: "end_turn",
        });
      },
      insertCandidates: (rows) => {
        calls.candidates.push(...rows);
        return Promise.resolve(rows.map((_, i) => `d${i}`));
      },
      finish: (_id, patch) => {
        calls.finished.push(patch);
        return Promise.resolve();
      },
      isOpen: () => Promise.resolve(true),
      liveSenses: (ids) => Promise.resolve(new Set(ids)),
      autoConfirm: (_u, _c, ids, discard) => {
        calls.autoConfirm.push({ ids, discard });
        return Promise.resolve();
      },
    },
  };
  return { deps, calls };
}

const INPUT: SaveInput = {
  language: "es",
  source_text: "Me quedé en blanco en el examen.",
  expressions: [
    {
      expression: "Quedarse en blanco",
      kind: "idiom",
      pos: "idiom",
      context: { sentence: "Me quedé en blanco en el examen.", translation: "시험에서 머리가 하얘졌다." },
      senses: [{ meaning: "머리가 하얘지다", cefr: "B1", tip: "시험·발표 상황에서 자주 씀" }],
    },
    {
      expression: "examen",
      kind: "word",
      pos: "noun",
      is_easy: true,
      context: { sentence: "Me quedé en blanco en el examen." },
      senses: [{ meaning: "시험", grammar: { gender: "m", article: "el" }, tip: "지워짐" }],
    },
  ],
};

Deno.test("toExtractShape: same sentence → one context id, recommended defaults to !is_easy", () => {
  const r = toExtractShape(INPUT);
  assertEquals(r.contexts.length, 1);
  assertEquals(r.candidates.map((c) => c.context_id), ["c1", "c1"]);
  assertEquals(r.candidates.map((c) => c.recommended), [true, false]);
  assert(r.candidates.every((c) => c.senses.every((s) => s.matched_sense_id === null)));
});

Deno.test("save: llm_import capture → cleaned candidates → done (no LLM call without existing expressions)", async () => {
  const { deps, calls } = fake();
  const r = await saveExpressions(deps, USER, INPUT);
  assertEquals(calls.captures, [{
    id: CAP,
    user_id: USER,
    lang: "es",
    source: "llm_import",
    raw_text: "Me quedé en blanco en el examen.",
    source_app: SOURCE_APP,
  }]);
  assertEquals(calls.langs, ["es"]);
  assertEquals(calls.claude.length, 0);
  // cleanOutput: 첫 글자 소문자, in_context 1개, 쉬운 단어 tip 없음, grammar 정리
  assertEquals(calls.candidates.map((c) => c.expression), ["quedarse en blanco", "examen"]);
  assertEquals(calls.candidates[0].senses[0].in_context, true);
  assertEquals(calls.candidates[1].senses[0].tip, null);
  assertEquals(calls.candidates[1].senses[0].grammar, { gender: "m", article: "el" });
  assertEquals(calls.candidates[0].context_translation, "시험에서 머리가 하얘졌다.");
  assertEquals(calls.autoConfirm.length, 0);
  assertEquals(calls.finished.length, 1);
  assertEquals(calls.finished[0].status, "done");
  assertEquals(calls.finished[0].prompt_version, "mcp-save-v1");
  assertEquals(r.status, "done");
  assertEquals(r.expressions.map((e) => e.already_saved), [false, false]);
});

Deno.test("save: an expression sent without a sentence does not get another expression's sentence", async () => {
  const { deps, calls } = fake();
  const [first, second] = INPUT.expressions;
  const r = await saveExpressions(deps, USER, { ...INPUT, expressions: [first, { ...second, context: undefined }] });
  assertEquals(calls.candidates.map((c) => c.context_sentence), ["Me quedé en blanco en el examen.", null]);
  assertEquals(calls.candidates[1].context_translation, null);
  assertEquals(r.warnings, []);
});

Deno.test("save: auto_save on → recommended ones confirmed right away", async () => {
  const { deps, calls } = fake({
    learner: { native_lang: "ko", target_lang: "es", auto_save: true, languages: [] },
  });
  await saveExpressions(deps, USER, INPUT);
  assertEquals(calls.autoConfirm, [{ ids: ["d0"], discard: false }]);
});

const BLANCO_SAVED = {
  saved: [{
    expression_id: "e1",
    lang: "es",
    text: "quedarse en blanco",
    norm_key: "quedarse en blanco",
    senses: [{ id: SAVED_SENSE, meaning: "머리가 하얘지다" }],
  }],
  matchSense: SAVED_SENSE,
};

Deno.test("save: a new expression sent as easy is not dropped when the others are already saved", async () => {
  const { deps, calls } = fake(BLANCO_SAVED);
  const r = await saveExpressions(deps, USER, INPUT);
  assertEquals(calls.autoConfirm, []);
  assertEquals(r.status, "done");
  assertEquals(r.expressions.map((e) => e.already_saved), [true, false]);
});

Deno.test("save: expression already saved → match_v1 (low) → duplicate when all of them are known", async () => {
  const { deps, calls } = fake(BLANCO_SAVED);
  const r = await saveExpressions(deps, USER, { ...INPUT, expressions: INPUT.expressions.slice(0, 1) });
  assertEquals(calls.claude.length, 1);
  assertEquals(calls.claude[0].effort, "low");
  assertEquals(calls.candidates[0].senses[0].matched_sense_id, SAVED_SENSE);
  assertEquals(calls.autoConfirm, [{ ids: ["d0"], discard: true }]);
  assertEquals(r.status, "duplicate");
  assertEquals(calls.finished[0].prompt_version, "mcp-save-v1+match-v1");
  assertEquals(r.expressions[0].already_saved, true);
});

Deno.test("save: no source_text → context sentences become the capture text", async () => {
  const { deps, calls } = fake();
  await saveExpressions(deps, USER, { ...INPUT, source_text: null });
  assertEquals(calls.captures[0].raw_text, "Me quedé en blanco en el examen.");
});

Deno.test("save: storing fails → capture marked failed, error rethrown", async () => {
  const { deps, calls } = fake();
  deps.analyze.insertCandidates = () => Promise.reject(new Error("db down"));
  await rejects(saveExpressions(deps, USER, INPUT), /db down/);
  assertEquals(calls.finished.map((f) => [f.status, f.error]), [["failed", "internal"]]);
});

Deno.test("not onboarded (no profile or no target_lang) → ToolError not_onboarded", async () => {
  for (const learner of [null, { native_lang: "ko", target_lang: null, auto_save: false, languages: [] }]) {
    const { deps, calls } = fake({ learner });
    await rejects(saveExpressions(deps, USER, INPUT), (e) => e instanceof ToolError && e.code === "not_onboarded");
    await rejects(getLearner(deps, USER), ToolError);
    assertEquals(calls.captures.length, 0);
  }
});

Deno.test("get_learner: native language, levels, supported languages", async () => {
  const { deps } = fake();
  const r = await getLearner(deps, USER);
  assertEquals(r.native_language, "ko");
  assertEquals(r.current_language, "es");
  assertEquals(r.languages, [{ language: "es", cefr_level: "B1" }]);
  assertEquals(r.supported_languages, ["en", "es", "fr", "ja", "zh"]);
});

Deno.test("get_today_review: language passes through, limit clamped, note added", async () => {
  const { deps, calls } = fake();
  const r = await getTodayReview(deps, USER, "ja", 999);
  await getTodayReview(deps, USER, null, 5);
  assertEquals(calls.review, [["ja", 50], [null, 5]]);
  assertEquals((r as Record<string, unknown>).lang, "ja");
  assert(typeof r.note === "string");
});

Deno.test("save: auto_save on but nothing recommended → the answer does not claim it was saved", async () => {
  const learner = { native_lang: "ko", target_lang: "es", auto_save: true, languages: [] };
  const where = async (recommended: boolean) => {
    const expressions = INPUT.expressions.map((e) => ({ ...e, recommended }));
    return (await saveExpressions(fake({ learner }).deps, USER, { ...INPUT, expressions })).where;
  };
  assert((await where(true)).startsWith("Saved to the library"));
  assert((await where(false)).startsWith("Waiting in the review list"));
});

Deno.test("reviewText: context sentences missing from the excerpt are appended, so the translation matches the text", () => {
  assertEquals(
    reviewText("Talking about work", ["We can't cut corners.", "He came clean."]),
    [
      "Talking about work",
      "We can't cut corners.",
      "He came clean.",
    ].join("\n"),
  );
  // 띄어쓰기·아포스트로피 모양만 다르면 이미 있는 것
  assertEquals(reviewText("Look: We can’t  cut corners.", ["We can't cut corners."]), "Look: We can’t  cut corners.");
  assertEquals(reviewText(null, ["A.", "B."]), "A.\nB.");
  assertEquals(reviewText("x".repeat(2000), ["We can't cut corners."]).slice(-24), "x…\nWe can't cut corners.");
  assertEquals(reviewText("  ", []), "");
});

Deno.test("reviewText: a context sentence past the length limit is kept, an emoji is not cut in half", () => {
  const [first, late] = ["He came clean.", "We can't cut corners."];
  const long = `${first} ${"x".repeat(1500)} ${late}`;
  const text = reviewText(long, [first, late]);
  assertEquals([text.length, text.startsWith(first), text.endsWith(`x…\n${late}`)], [1000, true, true]);
  // 붙일 자리를 내느라 줄이면서 빠지는 문장도 남는다
  const edge = reviewText(`${"x".repeat(970)} ${first} ${late}`, [first, late]);
  assertEquals([edge.length <= 1000, edge.endsWith(`x…\n${first}\n${late}`)], [true, true]);
  assertEquals(reviewText("x".repeat(1000), []), "x".repeat(1000));
  // 낱말 중간에서 끊지 않는다
  assertEquals(/^(word )+word…$/.test(reviewText("word ".repeat(300), [])), true);
  for (const lead of ["", "a"]) {
    const emoji = reviewText(lead + "😀".repeat(700), [late]);
    assertEquals([/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(emoji), emoji.endsWith(late)], [false, true]);
  }
});

Deno.test("toExtractShape: two expressions share a sentence and only the second has its translation → kept", () => {
  const item = (expression: string, translation: string | null): SaveInput["expressions"][number] => ({
    expression,
    kind: "word",
    pos: "verb",
    context: { sentence: "He came clean.", translation },
    senses: [{ meaning: "뜻", in_context: true }],
  });
  const shape = (...x: (string | null)[]) =>
    toExtractShape({ language: "en", expressions: x.map((tr, i) => item(`w${i}`, tr)) }).contexts;
  assertEquals(shape(null, "그는 털어놓았다.").map((c) => c.translation), ["그는 털어놓았다."]);
  assertEquals(shape("그는 털어놓았다.", null).map((c) => c.translation), ["그는 털어놓았다."]);
});
