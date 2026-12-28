import { deepStrictEqual as assertEquals, ok as assert, throws } from "node:assert";
import {
  buildPayload,
  buildQuizItems,
  type CandidateRow,
  clearRemoved,
  defaultSelection,
  matchOwnedSenses,
  type OwnedMatch,
  parseSelections,
  type Selection,
  splitRepeats,
  unseenMatches,
  withMatches,
} from "./confirm.ts";
import { acceptedWithReading, normalizeExpression } from "./text.ts";
import { emptyCardRow, Rating, review } from "./fsrs.ts";
import { HttpError } from "./http.ts";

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
  tags: ["travel"],
  state: "pending",
};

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
  assertEquals(d[0].senses[0].details, { reading: "zǒu", cefr: null, grammar: {}, tip: null, pos: null, tags: null });
  throws(() => parseSelections({ items: [{ expression: "x", senses: [] }] }), HttpError);
  throws(() => parseSelections({}), HttpError);
});

Deno.test("태그: 화면에서 정한 것이 먼저, 없으면 제안. 제안에 있던 것만 ai", () => {
  const tagsOf = (item: Record<string, unknown>, c = cand) => {
    const s = parseSelections({ items: [{ expression: "x", senses: [{ meaning: "m", index: 0 }], ...item }] });
    return buildPayload(capture, s, new Map([[c.id, c]]), new Map(), { markReviewed: true }).items[0].tags;
  };
  const id = "cand-1";
  assertEquals(tagsOf({ candidate_id: id }), [{ ref: "travel", source: "ai" }], "옛 앱, 자동 저장");
  assertEquals(tagsOf({ candidate_id: id, tags: [] }), [], "제안을 모두 뗌");
  assertEquals(tagsOf({ candidate_id: id, tags: ["travel", "my-id", "my-id", 3, " "] }), [
    { ref: "travel", source: "ai" },
    { ref: "my-id", source: "user" },
  ]);
  assertEquals(tagsOf({ candidate_id: id }, { ...cand, tags: null }), null, "제안 없음 → 저장 뒤에 고른다");
  assertEquals(tagsOf({ candidate_id: id }, { ...cand, tags: [] }), [], "맞는 태그 없음");
  const manual = { senses: [{ meaning: "m", details: { tags: ["work", "deck", "nope"] } }] };
  assertEquals(tagsOf(manual), [{ ref: "work", source: "ai" }], "직접 입력");
  assertEquals(tagsOf({ ...manual, tags: ["news"] }), [{ ref: "news", source: "user" }]);
  assertEquals(tagsOf({}), null, "뜻을 직접 적은 직접 입력");
});

Deno.test("quiz items at save: flashcard + cloze_saved + compose_saved only (AI items come later, #28)", () => {
  const items = buildQuizItems({
    expression: "quedé en blanco",
    displayForm: "quedarse en blanco",
    meaning: "머리가 하얘지다",
    grammar: {},
    sentence: cand.context_sentence,
  });
  assertEquals(items.map((i) => i.type), ["flashcard", "cloze_saved", "compose_saved"]);
  assertEquals(items[1].prompt.sentence, "Ayer me ___ en el examen.");
  assertEquals(items[1].accepted_answers, ["quedé en blanco"]);
  assert(items[1].uses_context && !items[0].uses_context);
  assert(!("translation" in items[1].prompt), "no translation given → none stored");
  // 문장 번역이 있으면 빈칸 문제 prompt에 같이 넣는다
  const withTr = buildQuizItems({
    expression: "papel",
    displayForm: "papel",
    meaning: "역할",
    grammar: {},
    sentence: "Jugó un papel.",
    translation: "역할을 했다.",
  });
  assertEquals(withTr[1].prompt.translation, "역할을 했다.");
  // 문맥 없는 직접 입력: 플래시카드만. 관사는 grammar.article
  assertEquals(
    buildQuizItems({ expression: "x", displayForm: "x", meaning: "뜻", grammar: { article: "el" } }).map((i) => i.type),
    ["flashcard"],
  );
  assertEquals(
    buildQuizItems({ expression: "x", displayForm: "x", meaning: "뜻", grammar: { article: "el" } })[0].prompt.front,
    "el x",
  );
  assertEquals(
    buildQuizItems({ expression: "eau", displayForm: "eau", meaning: "물", grammar: { article: "l'" } })[0].prompt
      .front,
    "l'eau",
  );
  // 잘린 문장: 플래시카드만 (힌트로는 보여줌)
  const tr = buildQuizItems({
    expression: "capital",
    displayForm: "capital",
    meaning: "수도",
    grammar: {},
    sentence: "…la capital del",
    truncated: true,
  });
  assertEquals(tr.map((i) => i.type), ["flashcard"]);
  assertEquals(tr[0].prompt.hint, "…la capital del");
});

Deno.test("ja: reading goes into flashcard and cloze accepted answers only for the same form", () => {
  const items = buildQuizItems({
    expression: "食べる",
    displayForm: "食べる",
    meaning: "먹다",
    grammar: {},
    reading: "たべる",
    sentence: "毎日パンを食べる。",
  });
  assertEquals(items[0].prompt.reading, "たべる");
  assertEquals(items[1].accepted_answers, ["食べる", "たべる"]);
  // 활용형(食べた)은 읽기와 안 맞으니 넣지 않음 — 저장한 표현이 활용형이어도 (기본형 食べる)
  assertEquals(acceptedWithReading("食べた", ["食べる"], "たべる"), ["食べた"]);
  const inflected = buildQuizItems({
    expression: "食べた",
    displayForm: "食べる",
    meaning: "먹다",
    grammar: {},
    reading: "たべる",
    sentence: "昨日寿司を食べた。",
  });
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
    HttpError,
  );
});

Deno.test("parseSelections: curly apostrophe in the expression becomes straight, sentence untouched", () => {
  const [s] = parseSelections({
    items: [{
      expression: "d’accord",
      base_form: "d’accord",
      context_sentence: "D’accord, on y va.",
      senses: [{ meaning: "좋아요" }],
    }],
  });
  assertEquals([s.expression, s.base_form, s.context_sentence], ["d'accord", "d'accord", "D’accord, on y va."]);
});

// --- 저장 직전 중복 확인 ---
const pick = (expression: string, meaning: string, more: Partial<Selection> = {}): Selection => ({
  expression,
  senses: [{ meaning }],
  ...more,
});
const ids = (sels: Selection[]) => sels.map((s) => s.senses.map((x) => x.matched_sense_id ?? null));
/** find_owned_senses 흉내 — 같은 표기만 찾는다 (표기 차이는 tests/db/spelling_variants.sql) */
const giveUp = [{ key: "give up", owned: [{ id: "e1", senses: [{ id: "s1", meaning: "포기하다" }] }] }];
const match = (sels: Selection[], saved: OwnedMatch[], cands = new Map<string, CandidateRow>()) =>
  ids(matchOwnedSenses(
    sels,
    sels.map((s) => {
      const key = normalizeExpression(s.base_form ?? s.expression);
      return saved.find((x) => x.key === key) ?? { key, owned: [] };
    }),
    cands,
  ));

Deno.test("clearRemoved: a match to a deleted sense is dropped, a live one stays", () => {
  const sel = {
    expression: "give up",
    senses: [{ meaning: "포기하다", matched_sense_id: "dead" }, { meaning: "넘기다", matched_sense_id: "live" }],
  } as unknown as Parameters<typeof clearRemoved>[0][number];
  assertEquals(clearRemoved([sel], new Set(["live"]))[0].senses.map((s) => s.matched_sense_id), [null, "live"]);
});

Deno.test("matchOwnedSenses: a typed-in meaning that is already saved becomes a re-save", () => {
  assertEquals(match([pick("give up", "포기하다")], giveUp), [["s1"]]);
  assertEquals(match([pick("Give  Up", "포기하다, 그만두다")], giveUp), [["s1"]]);
  assertEquals(match([pick("gave up", "포기하다", { base_form: "give up" })], giveUp), [["s1"]]);
  assertEquals(match([pick("give up", "그만두다")], giveUp), [[null]]);
  assertEquals(match([pick("give in", "포기하다")], giveUp), [[null]]);
});

Deno.test("matchOwnedSenses: the same meaning twice in one save is stored once", () => {
  assertEquals(match([pick("give up", "포기하다"), pick("give up", "포기하다")], []), [[null]]);
  assertEquals(match([pick("give up", "포기하다"), pick("give up", "포기하다")], giveUp), [[
    "s1",
  ]]);
  const matched = pick("give up", "x", { senses: [{ meaning: "단념하다", matched_sense_id: "s1" }] });
  assertEquals(match([matched, pick("give up", "포기하다")], giveUp), [["s1"]]);
  // 다른 뜻은 둘 다 남음
  assertEquals(match([pick("run", "달리다"), pick("run", "운영하다")], []), [[null], [null]]);
});

Deno.test("matchOwnedSenses: an edited meaning only matches the whole text", () => {
  const c = { ...cand, expression: "give up", base_form: null, senses: [{ ...cand.senses[0], meaning: "포기하다" }] };
  const map = new Map([[c.id, c]]);
  const sel = (meaning: string) => pick("give up", "", { candidate_id: c.id, senses: [{ meaning, index: 0 }] });
  assertEquals(match([sel("포기하다")], giveUp, map), [["s1"]]);
  assertEquals(match([sel("포기하다, 단념하다")], giveUp, map), [[null]]);
});

Deno.test("unseenMatches: only a reviewed candidate whose expression was saved after its analysis is asked about", () => {
  const c = { ...cand, expression: "give up", base_form: null, senses: [{ ...cand.senses[0], meaning: "그만두다" }] };
  const map = new Map([[c.id, c]]);
  const sel = pick("give up", "", { candidate_id: c.id, senses: [{ meaning: "그만두다", index: 0 }] });
  const ask = (s: Selection, newer: string[]) => unseenMatches([s], [s], giveUp, map, new Set(newer));
  assertEquals(ask(sel, ["s1"]).map((x) => [x.key, x.saved]), [[`${c.id}:0`, [{
    sense_id: "s1",
    meaning: "포기하다",
  }]]]);
  assertEquals(ask(sel, []), [], "분석이 이미 본 뜻");
  assertEquals(ask({ ...sel, senses: [{ meaning: "내려놓다", index: 0 }] }, ["s1"]), [], "검토에서 고친 뜻");
  assertEquals(ask({ ...sel, candidate_id: null }, ["s1"]), [], "직접 입력");
  assertEquals(ask({ ...sel, senses: [{ meaning: "그만두다", index: 0, matched_sense_id: "s1" }] }, ["s1"]), []);
});

Deno.test("withMatches: a saved meaning is given to one sense only", () => {
  const sel = pick("give up", "", {
    candidate_id: "c1",
    senses: [{ meaning: "그만두다", index: 0 }, { meaning: "단념하다", index: 1 }],
  });
  assertEquals(ids(withMatches([sel], new Map([["c1:0", "s1"], ["c1:1", "s1"]]))), [["s1", null]]);
  assertEquals(ids(withMatches([sel], new Map())), [[null, null]]);
});

Deno.test("matchOwnedSenses: a match under another spelling is left alone", () => {
  const sel = pick("give up", "", {
    senses: [{ meaning: "단념하다", matched_sense_id: "other" }, { meaning: "포기하다" }],
  });
  assertEquals(match([sel], giveUp), [["other", null]]);
});

Deno.test("matchOwnedSenses: other spellings — the expression that has the same meaning wins", () => {
  // はし: 橋(다리)와 箸(젓가락)가 읽기로 함께 찾아져도 뜻이 같은 쪽으로만
  const hashi = [{
    key: "はし",
    owned: [
      { id: "bridge", senses: [{ id: "s1", meaning: "다리" }] },
      { id: "chopsticks", senses: [{ id: "s2", meaning: "젓가락" }] },
    ],
  }];
  assertEquals(match([pick("はし", "젓가락")], hashi), [["s2"]]);
  assertEquals(match([pick("はし", "가장자리")], hashi), [[null]]);
  // 한 번에 저장하는 두 표기는 key가 같으면 하나로
  const both = [pick("low-key", "은근히"), pick("lowkey", "은근히")];
  const noneOwned = both.map(() => ({ key: "lowkey", owned: [] }));
  assertEquals(ids(matchOwnedSenses(both, noneOwned, new Map())), [[null]]);
});

Deno.test("splitRepeats: a typed-in word this capture already saved is dropped, the rest stays", () => {
  const typed = (matched: string | null) => ({
    ...pick("give up", "포기하다"),
    candidate_id: null,
    senses: [{ meaning: "포기하다", matched_sense_id: matched }],
  });
  const list = [typed("s1"), typed("s2"), typed(null)] as unknown as Parameters<typeof splitRepeats>[0];
  const { rest, repeated } = splitRepeats(list, new Set(["s1"]));
  assertEquals([rest.length, repeated.length], [2, 1]);
  assertEquals(rest.map((s) => s.senses[0].matched_sense_id), ["s2", null]);
});

Deno.test("parseSelections: 30 selections in one save are fine", () => {
  const items = Array.from({ length: 30 }, (_, i) => ({ expression: `word${i}`, senses: [{ meaning: "가" }] }));
  assertEquals((parseSelections({ items }) as unknown[]).length, 30);
});

Deno.test("resave: a card never studied stays new, only the sentence is added", () => {
  const sel = { ...defaultSelection(cand) };
  sel.senses = [{ ...sel.senses[0], matched_sense_id: "sense-old" }];
  const resaved = (state: number) =>
    buildPayload(
      capture,
      [sel],
      new Map([[cand.id, cand]]),
      new Map([["sense-old", { ...emptyCardRow(), state, id: "c" }]]),
      { markReviewed: true },
    ).items[0].senses[0].resave;
  assertEquals(resaved(0), null);
  assert(resaved(2));
});

Deno.test("manual entry: translation comes from the candidate with the same sentence", () => {
  const manual = (context_sentence: string) =>
    buildPayload(
      capture,
      [{
        candidate_id: null,
        expression: "examen",
        context_sentence,
        senses: [{ meaning: "시험", index: null }],
      }] as never,
      new Map([[cand.id, cand]]),
      new Map(),
      { markReviewed: true },
    ).items[0];
  assertEquals(manual(cand.context_sentence!).translation, cand.context_translation);
  assertEquals(manual("Otro examen.").translation, null);
});

Deno.test("문장을 통째로 저장하면 문맥이 없는 것으로 둔다. 기본형이 다르면 문장을 남긴다", () => {
  const saved = (expression: string, base_form: string | null, context_sentence: string) =>
    buildPayload(
      capture,
      [{
        candidate_id: null,
        expression,
        base_form,
        context_sentence,
        senses: [{ meaning: "뜻", index: null }],
      }] as never,
      new Map(),
      new Map(),
      { markReviewed: true },
    ).items[0];
  const whole = saved("No way", null, "No way!");
  assertEquals([whole.sentence, whole.senses[0].quiz_items.map((q) => q.type)], [null, ["flashcard"]]);
  assertEquals(whole.senses[0].quiz_items[0].prompt.hint, null);
  assertEquals(saved("No way", null, "No way, really?").sentence, "No way, really?");
  assertEquals(
    saved("Me quedé en blanco", "quedarse en blanco", "Me quedé en blanco.").sentence,
    "Me quedé en blanco.",
  );
});

Deno.test("예문에 표현 말고 남는 글자가 없으면 빈칸 문제를 내지 않는다", () => {
  const types = (expression: string, displayForm: string, sentence: string) =>
    buildQuizItems({ expression, displayForm, meaning: "뜻", sentence }).map((q) => q.type);
  assertEquals(types("No way", "No way", "No way!"), ["flashcard"]);
  assertEquals(types("Me quedé en blanco", "quedarse en blanco", "Me quedé en blanco."), [
    "flashcard",
    "compose_saved",
  ]);
  assertEquals(types("No way", "No way", "No way, really?"), ["flashcard", "cloze_saved", "compose_saved"]);
});

Deno.test("saved form is not in the example → blank the base form", () => {
  const items = buildQuizItems({
    expression: "gave up",
    displayForm: "give up",
    meaning: "포기하다",
    sentence: "I want to give up smoking.",
  });
  assertEquals(items.find((q) => q.type === "cloze_saved")?.prompt.sentence, "I want to ___ smoking.");
});

Deno.test("buildQuizItems: 한국어 문장에서 저장한 표현은 그 문장을 모범 답안으로 쓰는 작문을 만들지 않는다", () => {
  const types = (sentence: string, expression: string) =>
    buildQuizItems({ expression, displayForm: expression, meaning: "뜻", sentence, translation: "번역" }).map((q) =>
      q.type
    );
  assertEquals(types("오늘 회의에서 'low-hanging fruit'부터 처리하자는 얘기가 나왔다", "low-hanging fruit"), [
    "flashcard",
    "cloze_saved",
  ]);
  assertEquals(types("그건 deal breaker야", "deal breaker"), ["flashcard", "cloze_saved"]);
  assertEquals(types("이런 걸 忖度라고 한다", "忖度"), ["flashcard", "cloze_saved"]);
  // 외국어 문장에 한국 이름이 섞인 것은 그대로
  assertEquals(types("I finally met 민수 at the station yesterday.", "station"), [
    "flashcard",
    "cloze_saved",
    "compose_saved",
  ]);
});
