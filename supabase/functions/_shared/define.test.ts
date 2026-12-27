import { deepStrictEqual as assertEquals, rejects, throws } from "node:assert";
import { define, parseDefineRequest } from "./define.ts";
import type { CallClaude, ClaudeRequest } from "./anthropic.ts";
import { HttpError } from "./http.ts";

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

Deno.test("define: Korean or emoji is not an expression to learn → 422 without calling the model", async () => {
  const never: CallClaude = () => {
    throw new Error("must not call");
  };
  for (const expression of ["사과", "get 하다", "😂", "..."]) {
    await rejects(define({ expression, sentence: null, lang: "en" }, ctx, never), HttpError);
  }
});
