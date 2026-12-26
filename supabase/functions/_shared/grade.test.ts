import { deepStrictEqual as assertEquals, ok as assert, rejects } from "node:assert";
import {
  applyVerdict,
  findGraded,
  type GradeContext,
  GradeError,
  type GradeRequest,
  judge,
  parseGradeRequest,
  ruleMatch,
} from "./grade.ts";
import { emptyCardRow, Rating } from "./fsrs.ts";
import type { CallClaude, ClaudeRequest } from "./anthropic.ts";

const ID = "11111111-1111-1111-1111-111111111111";
function ctx(type: GradeContext["item"]["type"], accepted: string[] = [], model: string | null = null): GradeContext {
  return {
    item: {
      id: ID,
      type,
      sense_id: ID,
      prompt: { sentence: "Me ___.", instruction: "상황" },
      accepted_answers: accepted,
      model_answer: model,
    },
    card: { id: ID, sense_id: ID, ...emptyCardRow() },
    expression: "quedarse en blanco",
    meaning: "머리가 하얘지다",
    lang: "es",
  };
}
const req = (over: Partial<GradeRequest> = {}): GradeRequest => ({
  quiz_item_id: ID,
  card_id: ID,
  session_id: null,
  answer_text: null,
  self_rating: null,
  latency_ms: null,
  hint_used: false,
  request_id: null,
  ...over,
});
function fakeClaude(json: unknown, calls: ClaudeRequest[] = []): CallClaude {
  return async (r) => {
    calls.push(r);
    return { json, model: "m", stopReason: "end_turn", usage: null };
  };
}

Deno.test("ruleMatch ignores accents/case/spaces and reports exactness", () => {
  assertEquals(ruleMatch("quede en blanco", ["quedé en blanco"]), { ok: true, exact: false, match: "quedé en blanco" });
  assertEquals(ruleMatch("quedé en blanco", ["quedé en blanco"]).exact, true);
  assertEquals(ruleMatch("Quedé  en   blanco!", ["quedé en blanco"]).ok, true);
  assertEquals(ruleMatch("", ["x"]).ok, false);
});

Deno.test("flashcard uses self rating; missing rating is 400", async () => {
  const v = await judge(ctx("flashcard"), req({ self_rating: 4 }), null);
  assertEquals([v.rating, v.is_correct, v.judged_by], [Rating.Easy, null, "self"]);
  await rejects(() => judge(ctx("flashcard"), req(), null), GradeError);
});

Deno.test("cloze: accent slip is correct (Good) with spelling note, no LLM call", async () => {
  const calls: ClaudeRequest[] = [];
  const v = await judge(
    ctx("cloze_ai", ["quedé en blanco"]),
    req({ answer_text: "quede en blanco" }),
    fakeClaude({}, calls),
  );
  assertEquals([v.is_correct, v.rating, v.judged_by, v.spelling_note], [true, Rating.Good, "rule", "quedé en blanco"]);
  assertEquals(calls.length, 0);
});

Deno.test("cloze: rule miss → LLM low decides", async () => {
  const calls: ClaudeRequest[] = [];
  const v = await judge(
    ctx("cloze_saved", ["quedé en blanco"]),
    req({ answer_text: "quedó en blanco" }),
    fakeClaude({ correct: true, correct_answer: "quedó en blanco", feedback: "" }, calls),
  );
  assertEquals([v.is_correct, v.judged_by, calls[0].effort], [true, "llm", "low"]);
});

Deno.test("cloze: empty answer ('모르겠어요') is Again without LLM", async () => {
  const v = await judge(ctx("cloze_ai", ["x"]), req({ answer_text: "" }), fakeClaude({ correct: true }));
  assertEquals([v.is_correct, v.rating], [false, Rating.Again]);
});

Deno.test("compose: LLM verdict + feedback; LLM failure is ungraded (Hard), never guessed from the letters", async () => {
  const v = await judge(
    ctx("compose_ai", [], "Me quedé en blanco."),
    req({ answer_text: "Ayer me quede en blanco" }),
    fakeClaude({ correct: true, feedback: "좋아요", corrected: "Ayer me quedé en blanco." }),
  );
  assertEquals([v.is_correct, v.judged_by, v.feedback?.corrected], [true, "llm", "Ayer me quedé en blanco."]);

  const broken: CallClaude = async () => {
    throw new Error("down");
  };
  for (const [answer, claude] of [["Siempre me quedo en blanco", broken], ["asdf", null]] as const) {
    const u = await judge(ctx("compose_saved", [], "Me quedé en blanco."), req({ answer_text: answer }), claude);
    assertEquals([u.is_correct, u.rating, u.judged_by, u.correct_answer], [
      null,
      Rating.Hard,
      "rule",
      "Me quedé en blanco.",
    ]);
    assert(u.feedback?.text);
  }
  assertEquals((await judge(ctx("compose_saved"), req({ answer_text: "" }), null)).is_correct, false);
});

/** review_logs 한 줄을 흉내 낸다. race면 채점하는 사이 같은 요청이 먼저 들어온 것 */
function fakeAdmin(race?: Record<string, unknown>) {
  const rows: { request_id: string | null; result: unknown }[] = [];
  let calls = 0;
  const admin = {
    from: () => {
      const eq: Record<string, unknown> = {};
      const q = {
        select: () => q,
        eq: (k: string, v: unknown) => (eq[k] = v, q),
        maybeSingle: async () => ({ data: rows.find((r) => r.request_id === eq.request_id) ?? null, error: null }),
      };
      return q;
    },
    // deno-lint-ignore no-explicit-any
    rpc: async (_: string, { p_payload: p }: any) => {
      calls++;
      if (race) {
        rows.push({ request_id: p.request_id, result: race });
        return { data: "other", error: null };
      }
      rows.push({ request_id: p.request_id, result: p.result });
      return { data: p.log_id, error: null };
    },
  } as unknown as Parameters<typeof applyVerdict>[0];
  return { admin, calls: () => calls };
}

Deno.test("request_id: a retry gets the first result; without one nothing is looked up", async () => {
  const { admin } = fakeAdmin();
  const r = req({ self_rating: 3, request_id: ID });
  const c = ctx("flashcard");
  assertEquals(await findGraded(admin, ID, r), null);
  const { result, repeated } = await applyVerdict(admin, ID, c, r, await judge(c, r, null));
  assertEquals([result.rating, repeated], [Rating.Good, false]);
  assertEquals(await findGraded(admin, ID, r), result);
  assertEquals(await findGraded(admin, ID, req({ self_rating: 3 })), null);
});

Deno.test("request_id: when the same request was recorded meanwhile, its result wins", async () => {
  const { admin } = fakeAdmin({ rating: 1, next_due: "x" });
  const r = req({ self_rating: 3, request_id: ID });
  const c = ctx("flashcard");
  const { result, repeated } = await applyVerdict(admin, ID, c, r, await judge(c, r, null));
  assertEquals([result.rating, repeated], [1, true]);
  assertEquals(parseGradeRequest({ quiz_item_id: ID, card_id: ID, request_id: "nope" }).request_id, null);
});

Deno.test("compose with the hint opened: correct is Hard, wrong stays Again, cloze unaffected", async () => {
  const says = (correct: boolean): CallClaude => async () =>
    ({ json: { correct, feedback: "", corrected: "" } }) as Awaited<ReturnType<CallClaude>>;
  const rate = async (type: GradeContext["item"]["type"], correct: boolean, hint_used: boolean) =>
    (await judge(ctx(type, ["x"]), req({ answer_text: "x", hint_used }), says(correct))).rating;
  assertEquals(await rate("compose_ai", true, true), Rating.Hard);
  assertEquals(await rate("compose_saved", true, true), Rating.Hard);
  assertEquals(await rate("compose_ai", true, false), Rating.Good);
  assertEquals(await rate("compose_ai", false, true), Rating.Again);
  assertEquals(await rate("cloze_ai", true, true), Rating.Good);
  assertEquals(parseGradeRequest({ quiz_item_id: ID, card_id: ID }).hint_used, false);
});

Deno.test("parseGradeRequest validates ids and clamps answer", () => {
  const r = parseGradeRequest({ quiz_item_id: ID, card_id: ID, answer_text: " a ".repeat(400), latency_ms: 10 });
  assert(r.answer_text!.length <= 500);
  assertEquals(r.session_id, null);
  try {
    parseGradeRequest({ quiz_item_id: "x" });
    assert(false);
  } catch (e) {
    assert(e instanceof GradeError);
  }
});
