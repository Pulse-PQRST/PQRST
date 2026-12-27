import { deepStrictEqual as assertEquals, rejects, throws } from "node:assert";
import { define, type DefineRequest, parseDefineRequest, placeInSentence } from "./define.ts";
import type { CallClaude, ClaudeRequest } from "./anthropic.ts";
import { HttpError } from "./http.ts";

const ctx = { level: "B1", nativeLang: "ko", userId: "u1" };
const request = (r: Partial<DefineRequest>): DefineRequest => ({
  expression: "x",
  sentence: null,
  lang: "en",
  meaning: null,
  original: null,
  ...r,
});
const NULLG = { gender: null, article: null, plural: null, verb_class: null, adj_class: null, measure_word: null };

Deno.test("parseDefineRequest validates expression and lang", () => {
  assertEquals(parseDefineRequest({ expression: " papel ", lang: "es", sentence: " " }), {
    expression: "papel",
    sentence: null,
    lang: "es",
    meaning: null,
    original: null,
  });
  throws(() => parseDefineRequest({ expression: "", lang: "es" }), HttpError);
  throws(() => parseDefineRequest({ expression: "x", lang: "spanish" }), HttpError);
});

Deno.test("define: low effort, logged as define, details cleaned", async () => {
  let seen: ClaudeRequest | null = null;
  const claude: CallClaude = (req) => {
    seen = req;
    return Promise.resolve({
      json: {
        meaning: "역할",
        base_form: null,
        pos: "noun",
        kind: "word",
        reading: "pa-pel",
        cefr: "B1",
        grammar: { ...NULLG, gender: "m", article: "el" },
        tip: "jugar un papel",
        topic: "media",
        slang: false,
      },
      model: "m",
      stopReason: null,
      usage: null,
    });
  };
  const r = await define(request({ expression: "papel", sentence: "Ella jugó un papel.", lang: "es" }), ctx, claude);
  assertEquals(seen!.effort, "low");
  assertEquals(seen!.log?.fn, "define");
  assertEquals(r.meaning, "역할");
  assertEquals(r.details, {
    reading: null,
    cefr: "B1",
    grammar: { gender: "m", article: "el" },
    tip: "jugar un papel",
    pos: "noun",
    tags: ["media"],
  });
});

Deno.test("define: zh keeps reading; empty meaning → 422 no_meaning", async () => {
  const mk = (json: unknown): CallClaude => () => Promise.resolve({ json, model: "m", stopReason: null, usage: null });
  const r = await define(
    request({ expression: "走", lang: "zh" }),
    ctx,
    mk({
      meaning: "가다",
      base_form: null,
      pos: "verb",
      kind: "word",
      reading: "zǒu",
      cefr: "A1",
      grammar: NULLG,
      tip: null,
    }),
  );
  assertEquals(r.details.reading, "zǒu");
  assertEquals(r.details.tags, null);
  await rejects(
    define(request({ expression: "asdf", lang: "es" }), ctx, mk({ meaning: "" })),
    (e) => e instanceof HttpError && e.status === 422,
  );
});

Deno.test("define: Korean or emoji is not an expression to learn → 422 without calling the model", async () => {
  const never: CallClaude = () => {
    throw new Error("must not call");
  };
  for (const expression of ["사과", "get 하다", "😂", "..."]) {
    await rejects(define(request({ expression }), ctx, never), HttpError);
  }
});

Deno.test("define: a misspelled expression comes back corrected, without a tip about it", async () => {
  const mk = (json: Record<string, unknown>): CallClaude => () =>
    Promise.resolve({
      json: { pos: "verb", kind: "word", reading: null, cefr: "A2", grammar: NULLG, meaning: "받다", ...json },
      model: "m",
      stopReason: null,
      usage: null,
    });
  const ask = (
    expression: string,
    sentence: string | null,
    json: Record<string, unknown>,
    meaning: string | null = null,
  ) => define(request({ expression, sentence, meaning }), ctx, mk(json));

  const fixed = await ask("recieve", null, { expression: "receive", base_form: null, tip: "recieve는 오타" });
  assertEquals([fixed.expression, fixed.base_form, fixed.details.tip], ["receive", "receive", null]);
  // 틀린 철자를 기본형이라고 해도 쓰지 않는다
  assertEquals(
    (await ask("recieve", null, { expression: "receive", base_form: "recieve", tip: null })).base_form,
    "receive",
  );
  // 원문에 그대로 있는 글자와 이미 저장한 표현(뜻 추가)은 고치지 않는다
  const inText = await ask("recieve", "Did you Recieve it?", { expression: "receive", base_form: "receive", tip: "t" });
  assertEquals([inText.expression, inText.base_form, inText.details.tip], ["recieve", "receive", "t"]);
  assertEquals(
    (await ask("recieve", null, { expression: "receive", base_form: null, tip: null }, "받다")).expression,
    "recieve",
  );
  // 맞게 적었으면 그대로
  const same = await ask("receive", null, { expression: "receive", base_form: null, tip: "t" });
  assertEquals([same.expression, same.base_form, same.details.tip], ["receive", null, "t"]);
});

Deno.test("placeInSentence: the corrected word, its form and the sentence always agree", () => {
  const es = "Ellos tuvieron suerte.";
  const cases: [string, Parameters<typeof placeInSentence>, [string, string | null, string | null]][] = [
    ["활용형은 문장 그대로", ["tener", "tuvieron", es, "tuvieron"], ["tuvieron", "tener", es]],
    ["틀린 철자는 문장도", ["receive", "recieve", "I recieve it.", "receive"], ["receive", null, "I receive it."]],
    ["틀린 활용형", ["tener", "tubieron", "Ellos tubieron suerte.", "tuvieron"], ["tuvieron", "tener", es]],
    ["문장에 있는 더 긴 표현", ["tener suerte", "suerte", es, "tuvieron suerte"], [
      "tuvieron suerte",
      "tener suerte",
      es,
    ]],
    ["문장에 그대로 있으면 AI가 틀려도", ["suerte", "tuvieron", es, "x"], ["suerte", null, es]],
    ["문장에 없는 말", ["perro", "tuvieron", es, null], ["perro", null, null]],
    ["AI가 다른 말을 지어내면 떼어 낸다", ["perro", "tuvieron", es, "ladraron"], ["perro", null, null]],
    ["떨어진 짝", ["不但…而且", "不但…并且", "他不但聪明并且努力", "不但…并且"], [
      "不但…并且",
      "不但…而且",
      "他不但聪明并且努力",
    ]],
    ["문장이 없음", ["receive", "recieve", null, null], ["receive", null, null]],
  ];
  for (const [why, args, want] of cases) {
    const r = placeInSentence(...args);
    assertEquals([r.expression, r.base_form, r.sentence], want, why);
  }
});

Deno.test("define: a word corrected in review is final, and the learner's meaning is kept", async () => {
  let seen: ClaudeRequest | null = null;
  const claude: CallClaude = (req) => {
    seen = req;
    const json = {
      expression: "tener",
      in_sentence: "tuvieron",
      meaning: "가지다",
      base_form: null,
      pos: "verb",
      cefr: "A1",
      grammar: NULLG,
      tip: null,
    };
    return Promise.resolve({ json, model: "m", stopReason: null, usage: null });
  };
  const ask = (r: Partial<DefineRequest>) => define(request({ lang: "es", ...r }), ctx, claude);
  const sentence = "Ellos tubieron suerte.";
  const r = await ask({ expression: "tener", original: "tubieron", sentence, meaning: "(운이) 있다" });
  assertEquals([r.expression, r.base_form, r.sentence, r.meaning], [
    "tuvieron",
    "tener",
    "Ellos tuvieron suerte.",
    "(운이) 있다",
  ]);
  assertEquals(r.details.pos, "verb");
  assertEquals((seen!.schema.required as string[]).includes("in_sentence"), true);
  assertEquals((seen!.content[0] as { text: string }).text.includes("ORIGINAL: tubieron"), true);
  // 직접 입력에는 문장 이야기가 없다
  assertEquals("sentence" in (await ask({ expression: "tener" })), false);
  assertEquals((seen!.schema.required as string[]).includes("in_sentence"), false);
});
