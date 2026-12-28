import { deepStrictEqual as assertEquals, ok as assert, rejects, throws } from "node:assert";
import { define, parseDefineRequest } from "./define.ts";
import type { CallClaude, ClaudeRequest } from "./anthropic.ts";
import { HttpError } from "./http.ts";
import { buildSystem } from "./prompts/define_v9.ts";

const ctx = { level: "B1", nativeLang: "ko", userId: "u1" };
const NULLG = { gender: null, article: null, plural: null, verb_class: null, adj_class: null, measure_word: null };

Deno.test("parseDefineRequest validates expression and lang", () => {
  assertEquals(parseDefineRequest({ expression: " papel ", lang: "es", sentence: " " }), {
    expression: "papel",
    sentence: null,
    lang: "es",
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
  const r = await define({ expression: "papel", sentence: "Ella jugó un papel.", lang: "es" }, ctx, claude);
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
    { expression: "走", sentence: null, lang: "zh" },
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
    define({ expression: "asdf", sentence: null, lang: "es" }, ctx, mk({ meaning: "" })),
    (e) => e instanceof HttpError && e.status === 422,
  );
});

Deno.test("define: a stray Chinese character is taken out of a Korean meaning", async () => {
  const mk = (meaning: string): CallClaude => () =>
    Promise.resolve({ json: { meaning, base_form: "mind" }, model: "m", stopReason: null, usage: null });
  const of = async (meaning: string) =>
    (await define({ expression: "didn't mind", sentence: null, lang: "en" }, ctx, mk(meaning))).meaning;
  assertEquals(await of("开 신경 쓰다"), "신경 쓰다");
  assertEquals(await of("신경 쓰다"), "신경 쓰다");
  assertEquals(await of("한자(漢字)"), "한자(漢字)");
});

Deno.test("define: Korean or emoji is not an expression to learn → 422 without calling the model", async () => {
  const never: CallClaude = () => {
    throw new Error("must not call");
  };
  for (const expression of ["사과", "get 하다", "😂", "..."]) {
    await rejects(define({ expression, sentence: null, lang: "en" }, ctx, never), HttpError);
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
    known: string | null = null,
  ) => define({ expression, sentence, lang: "en" }, ctx, mk(json), known);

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

Deno.test("define: a sentence as long as the app's input is not cut, nor is its reading", async () => {
  const typed = "計".repeat(200);
  const reading = "けい".repeat(200);
  const claude: CallClaude = () =>
    Promise.resolve({
      json: {
        expression: typed,
        meaning: "뜻",
        base_form: null,
        reading,
        cefr: "B1",
        grammar: NULLG,
        tip: null,
        pos: null,
      },
      model: "m",
      stopReason: null,
      usage: null,
    });
  const r = await define(parseDefineRequest({ expression: typed, lang: "ja" }), ctx, claude);
  assertEquals([r.expression, r.base_form, r.details.reading], [typed, null, reading]);
});

Deno.test("define: 뜻을 이미 적었으면(뜻 추가) 기본형이 아니라 적은 글자의 읽는 법을 묻는다", () => {
  const input = { targetLang: "ja", nativeLang: "ko", level: "A2", expression: "忘れました", sentence: null };
  assert(buildSystem({ ...input, meaning: null }).includes("忘れました → わすれる)."));
  const known = buildSystem({ ...input, meaning: "잊었습니다" });
  assert(known.includes("忘れました → わすれました).") && !known.includes("→ わすれる)."));
});

Deno.test("define: a noun typed with its article is saved without it (es, fr)", async () => {
  const ask = async (
    lang: string,
    expression: string,
    json: Record<string, unknown> = {},
    known: string | null = null,
  ) => {
    const claude: CallClaude = () =>
      Promise.resolve({
        json: {
          expression,
          base_form: null,
          pos: "noun",
          kind: "word",
          reading: null,
          cefr: "A1",
          grammar: NULLG,
          meaning: "뜻",
          tip: null,
          ...json,
        },
        model: "m",
        stopReason: null,
        usage: null,
      });
    const r = await define({ expression, sentence: null, lang }, ctx, claude, known);
    return [r.base_form, r.details.grammar?.article];
  };
  assertEquals(await ask("es", "la mesa"), ["mesa", "la"]);
  assertEquals(await ask("fr", "L’eau"), ["eau", "l'"]);
  assertEquals(await ask("fr", "les manches", { base_form: "la manche" }), ["manche", "la"]);
  assertEquals(await ask("es", "el agua", { grammar: { ...NULLG, article: "el" } }), ["agua", "el"]);
  // 지명, 여러 낱말, 명사가 아닌 것, 이미 저장한 표현(뜻 추가)은 그대로
  assertEquals(await ask("es", "La Paz"), [null, undefined]);
  assertEquals(await ask("es", "la vuelta al mundo"), [null, undefined]);
  assertEquals(await ask("fr", "la suivre", { pos: "verb" }), [null, undefined]);
  assertEquals(await ask("es", "la mesa", {}, "탁자"), [null, undefined]);
  assertEquals(await ask("en", "la mesa"), [null, undefined]);
});

Deno.test("define: the gloss follows the headword; the learner's own meaning is kept", async () => {
  const json = { expression: "better", meaning: "더 좋은", base_form: "good", pos: "adjective", grammar: NULLG };
  const claude: CallClaude = () => Promise.resolve({ json, model: "m", stopReason: null, usage: null });
  const r = await define({ expression: "better", sentence: null, lang: "en" }, ctx, claude);
  assertEquals([r.base_form, r.meaning], ["good", "좋은"]);
  const own = await define({ expression: "better", sentence: null, lang: "en" }, ctx, claude, "더 좋은");
  assertEquals(own.meaning, "더 좋은");
});
