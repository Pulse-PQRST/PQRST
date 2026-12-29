import { deepStrictEqual as assertEquals, ok as assert, rejects } from "node:assert";
import {
  applyVerdict,
  findGraded,
  type GradeContext,
  type GradeRequest,
  judge,
  loadContext,
  parseGradeRequest,
  ruleMatch,
} from "./grade.ts";
import { emptyCardRow, Rating } from "./fsrs.ts";
import type { CallClaude, ClaudeRequest } from "./anthropic.ts";
import { HttpError } from "./http.ts";
import { buildSystem, composeFeedback, composeSchema, type GradeInput, isSentence } from "./prompts/grade_v5.ts";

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
const clozeOk = (over = {}) => ({
  sentence: "",
  grammatical: true,
  same_meaning: true,
  misspelled: false,
  same_expression: true,
  correct_answer: "x",
  feedback: "",
  ...over,
});
const composeOk = (over = {}) => ({
  found: "x",
  uses_expression: true,
  right_meaning: true,
  understandable: true,
  good: "",
  problem: "",
  corrected: "",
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
  assertEquals(ruleMatch("l’eau", ["l'eau"]).exact, true, "iPhone keyboard apostrophe");
  assertEquals(ruleMatch("Quedé  en   blanco!", ["quedé en blanco"]).ok, true);
  assertEquals(
    ruleMatch("お先に失礼します。", ["お先に失礼します"], "ja").exact,
    true,
    "sentence mark after the answer",
  );
  assertEquals(ruleMatch("quedé en blanco. ", ["quedé en blanco"]).exact, true, "iPhone double space");
  assertEquals(ruleMatch("quede en blanco.", ["quedé en blanco"]).exact, false);
  assertEquals(ruleMatch("a.m.", ["a.m."]).exact, true);
  assertEquals(ruleMatch("", ["x"]).ok, false);
});

Deno.test("flashcard uses self rating; missing rating is 400", async () => {
  const v = await judge(ctx("flashcard"), req({ self_rating: 4 }), null);
  assertEquals([v.rating, v.is_correct, v.judged_by], [Rating.Easy, null, "self"]);
  await rejects(() => judge(ctx("flashcard"), req(), null), HttpError);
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
    fakeClaude(clozeOk({ correct_answer: "quedó en blanco" }), calls),
  );
  assertEquals([v.is_correct, v.judged_by, calls[0].effort], [true, "llm", "low"]);
});

Deno.test("cloze: another right answer without its accents is graded with them (es, fr)", async () => {
  const grade = async (answer: string, accented: unknown, lang = "es") => {
    const graded: string[] = [];
    const claude: CallClaude = async (r) => {
      const fix = "accented" in (r.schema.properties as object);
      if (fix && accented instanceof Error) throw accented;
      if (!fix) graded.push((r.content[0] as { text: string }).text.match(/^ANSWER: (.*)$/m)![1]);
      return { json: fix ? { accented } : clozeOk(), model: "m", stopReason: "end_turn", usage: null };
    };
    const v = await judge({ ...ctx("cloze_saved", ["quedé en blanco"]), lang }, req({ answer_text: answer }), claude);
    return [v.is_correct, v.spelling_note, ...graded];
  };
  assertEquals(await grade("bloquee", "bloqueé"), [true, "bloqueé", "bloqueé"]);
  assertEquals(await grade("bloqueé", "bloqueé"), [true, null, "bloqueé"], "nothing missing");
  assertEquals(await grade("bloque", "bloqueé"), [true, null, "bloque"], "changed more than accents");
  assertEquals(await grade("bloquee", new Error("timeout")), [true, null, "bloquee"], "accent call failed");
  assertEquals(await grade("naive", "naïve", "en"), [true, null, "naive"], "not asked in English");
});

Deno.test("cloze: when the answer with accents fails, the answer as typed is graded", async () => {
  const graded: string[] = [];
  const claude: CallClaude = async (r) => {
    const text = (r.content[0] as { text: string }).text;
    const fix = "accented" in (r.schema.properties as object);
    const answer = text.match(/^ANSWER: (.*)$/m)![1];
    if (!fix) graded.push(answer);
    else assert(text.includes("TRANSLATION: 어렸을 때"), text);
    return {
      json: fix ? { accented: "Cuándo" } : clozeOk({ same_meaning: answer === "Cuando" }),
      model: "m",
      stopReason: "end_turn",
      usage: null,
    };
  };
  const c = ctx("cloze_ai", ["Mientras"]);
  c.item.prompt = { sentence: "___ era niño, vivía aquí.", translation: "어렸을 때 여기 살았다." };
  const v = await judge(c, req({ answer_text: "Cuando" }), claude);
  assertEquals([v.is_correct, v.spelling_note, ...graded], [true, null, "Cuándo", "Cuando"]);
});

Deno.test("ruleMatch: a missing accent is forgiven, an added one makes another word (es, fr)", () => {
  const ok = (answer: string, right: string, lang = "es") => ruleMatch(answer, [right], lang).ok;
  assertEquals([ok("hablo", "habló"), ok("ano", "año"), ok("celebre", "célèbre", "fr")], [true, true, true]);
  assertEquals([ok("habló", "hablo"), ok("papá", "papa"), ok("où", "ou", "fr")], [false, false, false]);
  assertEquals(ok("célébre", "célèbre", "fr"), true, "wrong direction, same place");
  assertEquals(ok("coeur", "cœur", "fr"), true);
  assertEquals(ruleMatch("habló", ["hablo", "habló"], "es").ok, true, "another accepted answer");
  assertEquals(ok("naïve", "naive", "en"), true);
});

/** 일본어 빈칸 하나를 채점하고 결과와 AI가 받은 답을 돌려준다 */
async function gradeJa(
  expression: string,
  reading: string,
  model: string,
  sentence: string,
  answer: string,
  over = {},
) {
  const calls: ClaudeRequest[] = [];
  const c = { ...ctx("cloze_ai", [model], model), lang: "ja", expression, reading };
  c.item.prompt = { sentence };
  const v = await judge(
    c,
    req({ answer_text: answer }),
    fakeClaude(clozeOk({ same_expression: true, ...over }), calls),
  );
  return { v, asked: (calls[0]?.content[0] as { text: string } | undefined)?.text.match(/^ANSWER: (.*)$/m)?.[1] };
}

Deno.test("cloze: a first kana that happens to equal the particle before the blank stays (ja)", async () => {
  const asked = async (...a: [string, string, string, string, string]) => (await gradeJa(...a)).asked;
  assertEquals(await asked("似る", "にる", "似ている", "弟は父に___。", "にている"), "にている");
  assertEquals(await asked("晴れる", "はれる", "晴れた", "今日は___。", "はれた"), "はれた");
  assertEquals(await asked("帰る", "かえる", "帰りたい", "いつか___。", "かえりたい"), "かえりたい");
  // 조사까지 쓴 답은 뗀다
  assertEquals(await asked("食べる", "たべる", "食べた", "昨日、すしを___。", "をたべました"), "たべました");
  assertEquals(await asked("行く", "いく", "行った", "海に___。", "に行きました"), "行きました");
  assertEquals(await asked("会う", "あう", "会った", "友達に___。", "にあいました"), "あいました");
  assertEquals(await asked("似る", "にる", "似ている", "弟は父に___。", "弟は父ににています。"), "にています。");
});

Deno.test("cloze: a kana answer the LLM accepts also shows its kanji; a dakuten slip is wrong (ja)", async () => {
  const eat = ["食べる", "たべる", "食べた", "昨日、すしを___。"] as const;
  const kana = (await gradeJa(...eat, "たべました")).v;
  assertEquals([kana.is_correct, kana.spelling_note], [true, "食べました (たべました)"]);
  assertEquals((await gradeJa(...eat, "食べました")).v.spelling_note, null);
  assertEquals((await gradeJa(...eat, "いただいた", { same_expression: false })).v.spelling_note, null);
  const slip = (await gradeJa("頑張る", "がんばる", "頑張った", "みんなよく___。", "かんばりました")).v;
  assertEquals([slip.is_correct, slip.rating], [false, Rating.Again]);
  assert(slip.feedback?.text.includes("탁점"));
  // 所와 階는 두 가지로 읽는 말이 많다. AI가 맞다고 하면 탁점이 달라도 정답이다
  const both = async (...a: [string, string, string, string, string]) => (await gradeJa(...a)).v.is_correct;
  assertEquals(await both("研究所", "けんきゅうじょ", "研究所", "___で働く。", "けんきゅうしょ"), true);
  assertEquals(await both("三階", "さんがい", "三階", "___に住む。", "さんかい"), true);
  assertEquals(await both("研究所", "けんきゅうじょ", "研究所", "___で働く。", "げんきゅうじょ"), false);
});

Deno.test("romaji and pinyin are wrong without LLM, in blanks and compositions", async () => {
  const calls: ClaudeRequest[] = [];
  const grade = async (type: "cloze_ai" | "compose_ai", lang: string, expression: string, answer: string) => {
    const c = { ...ctx(type, [expression], expression), lang, expression };
    const v = await judge(c, req({ answer_text: answer }), fakeClaude({ ...clozeOk(), ...composeOk() }, calls));
    return [v.is_correct, v.feedback?.text];
  };
  const [han, kana] = [[false, "한자로 입력해 주세요."], [false, "히라가나나 한자로 입력해 주세요."]];
  assertEquals(await grade("compose_ai", "zh", "帮忙", "ni xuyao wo bangmang ma"), han);
  assertEquals(await grade("cloze_ai", "ja", "諦める", "akirameta"), kana);
  assertEquals(await grade("compose_ai", "ja", "迷惑", "meiwaku wo kakete sumimasen"), kana);
  assertEquals(calls.length, 0);
  assertEquals((await grade("compose_ai", "zh", "yyds", "ta zhen shi yyds"))[0], true, "no Han in the expression");
  assertEquals((await grade("cloze_ai", "ja", "パソコン", "PC"))[0], true, "an abbreviation");
});

Deno.test("cloze: another word with the same meaning is correct but comes back sooner (Hard)", async () => {
  const llm = fakeClaude(clozeOk({ same_expression: false }));
  const v = await judge(ctx("cloze_saved", ["quedé en blanco"]), req({ answer_text: "me bloqueé" }), llm);
  assertEquals([v.is_correct, v.rating], [true, Rating.Hard]);
  assert(v.feedback?.text.includes("quedé en blanco"));
});

Deno.test("cloze: every check has to pass", async () => {
  for (const over of [{ grammatical: false }, { same_meaning: false }, { misspelled: true }]) {
    const v = await judge(ctx("cloze_ai", ["x"]), req({ answer_text: "y" }), fakeClaude(clozeOk(over)));
    assertEquals([v.is_correct, v.rating], [false, Rating.Again]);
  }
});

Deno.test("cloze: Korean instead of the target language is wrong without LLM", async () => {
  const calls: ClaudeRequest[] = [];
  const v = await judge(ctx("cloze_ai", ["x"]), req({ answer_text: "당황" }), fakeClaude(clozeOk(), calls));
  assertEquals([v.is_correct, v.feedback?.text, calls.length], [false, "스페인어로 입력해 주세요.", 0]);
});

Deno.test("cloze: an answer that repeats the text next to the blank is correct without LLM", async () => {
  const c = ctx("cloze_saved", ["円滑", "えんかつ"], "円滑");
  c.lang = "ja";
  c.reading = "えんかつ";
  c.item.prompt = { sentence: "会議を___に進める。" };
  for (const a of ["円滑に", "えんかつに"]) {
    const v = await judge(c, req({ answer_text: a }), null);
    assertEquals([v.is_correct, v.judged_by], [true, "rule"], a);
  }
  assertEquals((await judge(c, req({ answer_text: "円滑で" }), null)).is_correct, false);
});

Deno.test("cloze: a kana answer shows its kanji spelling, conjugated too (ja)", async () => {
  const note = async (answer: string, accepted: string[], expression: string, reading: string) => {
    const c = { ...ctx("cloze_saved", accepted, accepted[0]), lang: "ja", expression, reading };
    const v = await judge(c, req({ answer_text: answer }), null);
    return [v.is_correct, v.correct_answer, v.spelling_note];
  };
  const transfer = ["乗り換えれば", "乗り換えたら", "のりかえれば", "のりかえたら"];
  const as = (kanji: string, kana: string) => [true, kanji, `${kanji} (${kana})`];
  assertEquals(await note("のりかえたら", transfer, "乗り換える", "のりかえる"), as("乗り換えたら", "のりかえたら"));
  assertEquals(await note("ノリカエレバ", transfer, "乗り換える", "のりかえる"), as("乗り換えれば", "のりかえれば"));
  assertEquals(await note("乗り換えたら", transfer, "乗り換える", "のりかえる"), [true, "乗り換えたら", null]);
  const convenient = ["都合", "つごう", "じじょう"];
  assertEquals(await note("つごう", convenient, "都合", "つごう"), as("都合", "つごう"));
  assertEquals(await note("じじょう", convenient, "都合", "つごう"), [true, "じじょう", null], "another word");
  assertEquals(
    await note("うるさくて", ["うるさくて"], "うるさい", "うるさい"),
    [true, "うるさくて", null],
    "no kanji",
  );
});

Deno.test("cloze: the LLM gets the answer without repeated words, and the translation on screen", async () => {
  const calls: ClaudeRequest[] = [];
  const c = ctx("cloze_saved", ["諦め"], "諦め");
  c.lang = "ja";
  c.item.prompt = { sentence: "最後まで___ないでください。", translation: "끝까지 포기하지 마세요." };
  await judge(c, req({ answer_text: "あきらめない" }), fakeClaude(clozeOk(), calls));
  const text = (calls[0].content[0] as { text: string }).text;
  assert(text.includes("最後まであきらめないでください。") && text.includes("끝까지 포기하지 마세요."), text);
});

Deno.test("compose_saved: graded against the translation on screen, or the current meaning without one", async () => {
  const calls: ClaudeRequest[] = [];
  const c = ctx("compose_saved", [], "Me quedé en blanco.");
  const text = () => (calls.at(-1)!.content[0] as { text: string }).text;
  const answer = req({ answer_text: "Me quedé en casa." });
  const v = await judge(
    { ...c, translation: "머리가 하얘졌어요." },
    answer,
    fakeClaude(composeOk({ same_message: false }), calls),
  );
  assertEquals(v.is_correct, false);
  assert(text().includes("머리가 하얘졌어요."));
  await judge({ ...c, meaning: "멍해지다" }, answer, fakeClaude(composeOk(), calls));
  assert(text().includes("멍해지다") && !text().includes("상황"));
});

Deno.test("compose: a Korean sentence is wrong without LLM; a Korean name inside is fine", async () => {
  const calls: ClaudeRequest[] = [];
  const c = ctx("compose_ai", [], "m");
  assertEquals(
    (await judge(c, req({ answer_text: "시험 볼 때 quedé en blanco 했어요" }), fakeClaude(composeOk(), calls)))
      .is_correct,
    false,
  );
  assertEquals(calls.length, 0);
  assertEquals(
    (await judge(c, req({ answer_text: "민수 se quedó en blanco" }), fakeClaude(composeOk(), calls))).is_correct,
    true,
  );
});

Deno.test("cloze: a wrong answer shows the stored answer, not the one the LLM made up", async () => {
  const grade = (correct_answer: string) =>
    judge(
      ctx("cloze_ai", ["talk us into"]),
      req({ answer_text: "talk me into" }),
      fakeClaude(clozeOk({ same_meaning: false, correct_answer, feedback: "이유" })),
    );
  for (const made of ["", "talk someone into"]) {
    const v = await grade(made);
    assertEquals([v.is_correct, v.correct_answer, v.feedback?.text], [false, "talk us into", "이유"]);
  }
  // 틀렸다면서 정답으로 그 답을 다시 적었으면 설명도 믿지 않는다
  const v = await grade("talk me into");
  assertEquals([v.is_correct, v.correct_answer, v.feedback], [false, "talk us into", null]);
});

Deno.test("cloze: empty answer ('모르겠어요') is Again without LLM", async () => {
  const v = await judge(ctx("cloze_ai", ["x"]), req({ answer_text: "" }), fakeClaude(clozeOk()));
  assertEquals([v.is_correct, v.rating], [false, Rating.Again]);
});

Deno.test("compose: LLM verdict + feedback; LLM failure is ungraded (Hard), never guessed from the letters", async () => {
  const v = await judge(
    ctx("compose_ai", [], "Me quedé en blanco."),
    req({ answer_text: "Ayer me quede en blanco" }),
    fakeClaude(composeOk({ good: "좋아요", corrected: "Ayer me quedé en blanco." })),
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
  const rows: { request_id: string | null; result: unknown; answer_text?: unknown }[] = [];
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
      rows.push({ request_id: p.request_id, result: p.result, answer_text: p.answer_text });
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

Deno.test("request_id: a changed answer gets the first result and the answer it was graded with", async () => {
  const { admin, calls } = fakeAdmin();
  const c = ctx("cloze_saved", ["give up"]);
  const first = req({ answer_text: "", request_id: ID });
  await applyVerdict(admin, ID, c, first, await judge(c, first, null));
  const again = await findGraded(admin, ID, req({ answer_text: "give up", request_id: ID }));
  assertEquals([again?.is_correct, again?.graded_answer, calls()], [false, "", 1]);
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
    ({
      json: { ...clozeOk(), ...composeOk(), grammatical: correct, uses_expression: correct },
    }) as Awaited<ReturnType<CallClaude>>;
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
    assert(e instanceof HttpError);
  }
});

Deno.test("zh: an expression without Han (KTV) is answered as typed; pinyin for Han stays wrong", async () => {
  const c = (accepted: string[]) => ({ ...ctx("cloze_saved", accepted), lang: "zh" });
  assertEquals((await judge(c(["KTV"]), req({ answer_text: "ktv" }), null)).is_correct, true);
  assertEquals((await judge(c(["KTV"]), req({ answer_text: "abc" }), null)).is_correct, false);
  // 다른 정답에 한자가 섞여도 모범 답안대로 쓰면 정답
  assertEquals((await judge(c(["yyds", "永远的神"]), req({ answer_text: "yyds" }), null)).is_correct, true);
  assertEquals((await judge(c(["yyds", "永远的神"]), req({ answer_text: "永远的神" }), null)).is_correct, true);
  assertEquals((await judge(c(["学习", "xuéxí"]), req({ answer_text: "xuexi" }), null)).is_correct, false);
  assertEquals((await judge(c(["学习"]), req({ answer_text: "学习" }), null)).is_correct, true);
});

/** 지난 복습 한 줄과 지금 세션 날짜를 주는 가짜. 기록된 카드 값을 돌려준다 */
async function gradeHard(
  state: number,
  /** 오래된 것부터 */
  logs: { rating: number; date: string }[],
  today = "2026-12-27",
  rating: 1 | 2 | 3 = 2,
) {
  // deno-lint-ignore no-explicit-any
  let card: any;
  const admin = {
    from: (table: string) => {
      let before = "9999";
      const q = {
        select: () => q,
        eq: () => q,
        lt: (_: string, date: string) => (before = date, q),
        order: () => q,
        limit: () => q,
        maybeSingle: async () => ({
          data: table === "quiz_sessions" ? { local_date: today } : logs.findLast((x) => x.date < before) ?? null,
          error: null,
        }),
      };
      return q;
    },
    // deno-lint-ignore no-explicit-any
    rpc: async (_: string, { p_payload: p }: any) => (card = p.card, { data: p.log_id, error: null }),
  } as unknown as Parameters<typeof applyVerdict>[0];
  const now = new Date("2026-12-27T03:00:00Z");
  const base = ctx("flashcard");
  const c = {
    ...base,
    card: {
      ...base.card,
      state,
      stability: state ? 1.2 : 0,
      difficulty: state ? 6 : 0,
      reps: state ? 1 : 0,
      last_review: state ? "2026-12-26T03:00:00Z" : null,
    },
  };
  const r = req({ self_rating: rating, session_id: ID });
  await applyVerdict(admin, ID, c, r, await judge(c, r, null), now);
  return { state: card.state, days: (Date.parse(card.due) - now.getTime()) / 86400000 };
}

Deno.test("Hard on two days in a row leaves the learning steps; the same day or another rating does not", async () => {
  const again = await gradeHard(1, [{ rating: 2, date: "2026-12-26" }]);
  assertEquals(again.state, 2);
  assert(again.days >= 2 && again.days <= 3, String(again.days));
  assertEquals((await gradeHard(1, [{ rating: 2, date: "2026-12-27" }])).state, 1);
  assertEquals((await gradeHard(1, [{ rating: 1, date: "2026-12-26" }])).state, 1);
  assertEquals((await gradeHard(1, [])).state, 1);
  // 날마다 '오늘 다시' 뒤에 '어려움'
  const daily = [{ rating: 1, date: "2026-12-26" }, { rating: 2, date: "2026-12-26" }, {
    rating: 1,
    date: "2026-12-27",
  }];
  assertEquals((await gradeHard(1, daily)).state, 2);
  assertEquals((await gradeHard(0, [])).state, 1);
});

Deno.test("작문 채점은 표현을 찾아 옮겨 쓴 다음에 썼는지 답한다 (활용형을 '안 썼다'고 하던 것)", () => {
  const q = {
    kind: "compose" as const,
    targetLang: "ja",
    expression: "片付ける",
    meaning: "치우다",
    prompt: "",
    modelAnswer: null,
    accepted: [],
    answer: "",
  };
  assertEquals(composeSchema({ translation: null }).required.slice(0, 2), ["found", "uses_expression"]);
  // 고친 문장이 설명보다 먼저여야 이유가 고친 것과 맞는다
  assertEquals(composeSchema({ translation: null }).required.slice(-3), ["corrected", "good", "problem"]);
  const system = buildSystem(q);
  assert(system.indexOf('"found"') < system.indexOf('"uses_expression"'));
  // 번역을 보여 준 문제는 그 뜻이 되어야 해서 상황 안내를 넣지 않는다
  assert(system.includes("fits TASK does not matter"));
  assert(!buildSystem({ ...q, translation: "치워 줘" }).includes("TASK"));
});

Deno.test("작문 채점: 문장을 통째로 저장한 표현은 핵심 문형만 쓰면 된다", () => {
  for (const x of ["have a lot on one's plate", "take it for granted", "お先に失礼します", "你吃饭了吗"]) {
    assert(!isSentence(x), x);
  }
  for (const x of ["コミュニケーション能力", "インターネットバンキング"]) assert(!isSentence(x), x);
  for (
    const x of [
      "I haven't had time to finish my homework",
      "我昨天没有时间去超市买东西",
      "レストランを予約しておきました",
    ]
  ) {
    assert(isSentence(x), x);
  }
  const q: GradeInput = {
    kind: "compose",
    targetLang: "en",
    meaning: "m",
    prompt: "상황",
    modelAnswer: null,
    accepted: [],
    answer: "x",
    expression: "put off",
  };
  const long = buildSystem({ ...q, expression: "I haven't had time to finish my homework" });
  assert(long.includes("KEY PART") && !long.includes("itself, in any inflection"));
  const short = buildSystem(q);
  assert(!short.includes("KEY PART") && short.includes("itself, in any inflection"));
});

Deno.test("작문 설명: 맞게 썼고 고친 것도 없으면 '고칠 점'은 뺀다", () => {
  const meet = { expression: "put off", meaning: "미루다" };
  const j = composeOk({ good: "잘 썼어요.", problem: "어순을 바꾸세요.", corrected: "We put the meeting off." });
  assertEquals(composeFeedback(j, "we put the meeting off", meet), "잘 썼어요.");
  assertEquals(composeFeedback({ ...j, corrected: "" }, "We put the meeting off.", meet), "잘 썼어요.");
  // 고친 것이 있거나 오답이면 이유를 보여 준다
  assertEquals(composeFeedback(j, "We put the meetings off.", meet), "잘 썼어요. 어순을 바꾸세요.");
  assertEquals(
    composeFeedback({ ...j, uses_expression: false }, "We put the meeting off.", meet),
    "잘 썼어요. 어순을 바꾸세요.",
  );
  assertEquals(composeFeedback(null, "x", meet), "");
  // 오답인데 AI가 이유를 비웠으면 걸린 항목으로 채운다
  const why = (over: Record<string, unknown>) =>
    composeFeedback({ ...j, problem: "", ...over }, "We put the meeting off.", meet);
  assertEquals(why({ uses_expression: false }), "잘 썼어요. 'put off' 표현을 쓰지 않았어요.");
  assertEquals(why({ right_meaning: false }), "잘 썼어요. 여기서는 '미루다'의 뜻으로 쓰이지 않았어요.");
  assertEquals(why({ understandable: false }), "잘 썼어요. 무슨 뜻인지 알기 어려운 문장이에요.");
  assertEquals(why({ same_message: false }), "잘 썼어요. 보여 준 뜻과 다른 내용이에요.");
});

Deno.test("푸는 사이 지운 뜻은 채점하지 않는다", async () => {
  // deno-lint-ignore no-explicit-any
  const rows: Record<string, any> = {
    quiz_items: { id: "q", type: "cloze_saved", sense_id: "s", prompt: {}, accepted_answers: [], contexts: null },
    cards: { id: "c", sense_id: "s" },
    senses: {
      meaning: "",
      reading: null,
      deleted_at: "2026-12-28",
      expressions: { text: "", base_form: "", lang: "zh" },
    },
  };
  const admin = {
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: () => Promise.resolve({ data: rows[table], error: null }),
        single: () => Promise.resolve({ data: rows[table], error: null }),
      };
      return q;
    },
  };
  // deno-lint-ignore no-explicit-any
  const load = () => loadContext(admin as any, "u", { quiz_item_id: "q", card_id: "c", session_id: null } as any);
  await rejects(load, (e) => e instanceof HttpError && e.status === 404 && e.code === "sense_deleted");
  rows.senses.deleted_at = null;
  assertEquals((await load()).lang, "zh");
});

Deno.test("cloze: 一 may be left out of 一 + measure word right after a verb (zh)", async () => {
  const grade = async (sentence: string, answer: string, right: string) => {
    const c = { ...ctx("cloze_ai", [right]), lang: "zh", expression: right };
    c.item.prompt = { sentence };
    const calls: ClaudeRequest[] = [];
    const v = await judge(c, req({ answer_text: answer }), fakeClaude(clozeOk({ grammatical: false }), calls));
    return [v.is_correct, calls.length];
  };
  assertEquals(await grade("外面下雨了，你带___伞吧。", "把", "一把"), [true, 0]);
  assertEquals(await grade("我昨天买了___书。", "本", "一本"), [true, 0]);
  // 앱의 규칙으로 정하지 않고 AI에 묻는다
  assertEquals(await grade("我昨天买了___书。", "个", "一本"), [false, 1]);
  assertEquals(await grade("教室里只有___人。", "个", "一个"), [false, 1]);
  assertEquals(await grade("___人来了。", "个", "一个"), [false, 1]);
  assertEquals(await grade("伞我要___。", "把", "一把"), [false, 1]);
  assertEquals(await grade("我们要___走。", "起", "一起"), [false, 1]);
});

Deno.test("cloze: the s of the statement form is wrong in ne ... pas commands (fr)", async () => {
  const grade = async (sentence: string, answer: string, right: string) => {
    const c = { ...ctx("cloze_ai", [right]), lang: "fr", expression: right };
    c.item.prompt = { sentence };
    return (await judge(c, req({ answer_text: answer }), fakeClaude(clozeOk()))).is_correct;
  };
  assertEquals(await grade("Ne ___ pas sans moi !", "t'en vas", "t'en va"), false);
  assertEquals(await grade("Attends ! Ne ___ jamais seul.", "manges", "mange"), false);
  assertEquals(await grade("Ne ___ pas sans moi !", "t'en va", "t'en va"), true);
  assertEquals(await grade("Tu ne ___ pas de viande ?", "manges", "mange"), true, "a statement: ask the LLM");
  assertEquals(await grade("Ne ___ pas sans moi !", "pars", "t'en va"), true, "another verb: ask the LLM");
});
