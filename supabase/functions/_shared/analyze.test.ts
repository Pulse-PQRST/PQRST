// analyze 단위 테스트 — DB·Anthropic 없이 가짜 의존성으로
//   deno test --config capture/deno.json _shared/
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import { type AnalyzeDeps, type CandidateInsert, type FinishPatch, runAnalysis } from "./analyze.ts";
import type { ClaudeRequest } from "./anthropic.ts";
import { LlmError } from "./anthropic.ts";

const CAP = "c0000000-0000-0000-0000-000000000001";
const USER = "aaaaaaaa-0000-0000-0000-000000000001";
const SAVED_SENSE = "50000000-0000-0000-0000-000000000001";

function sense(meaning: string, inContext: boolean, matched: string | null = null) {
  return {
    meaning,
    in_context: inContext,
    matched_sense_id: matched,
    cloze: inContext
      ? {
        sentence: "Me ___ ayer.",
        answer: "quedé en blanco",
        accepted_answers: [],
        translation: "어제 머리가 하얘졌어.",
      }
      : null,
    compose: inContext
      ? { prompt: "시험에서 아무 생각이 안 났던 일을 말해 보세요.", model_answer: "Me quedé en blanco." }
      : null,
  };
}

function cand(expression: string, opts: Partial<Record<string, unknown>> = {}) {
  return {
    expression,
    base_form: null,
    pos: "phrase",
    cefr_level: "B1",
    article: null,
    recommended: true,
    is_easy: false,
    context_sentence: "Me quedé en blanco.",
    senses: [sense("머리가 하얘지다", true)],
    ...opts,
  };
}

function setup(over: {
  text?: string | null;
  image?: string | null;
  status?: string;
  output?: unknown;
  matchOutput?: unknown;
  saved?: { norm_key: string; senseId: string; meaning: string }[];
  autoSave?: boolean;
  throwLlm?: Error;
} = {}) {
  const calls: ClaudeRequest[] = [];
  const inserted: CandidateInsert[] = [];
  const finished: FinishPatch[] = [];
  const confirmed: { ids: string[]; discard: boolean }[] = [];
  const lookups: string[][] = [];
  const profileLangs: string[] = [];
  const deps: AnalyzeDeps = {
    loadCapture: async () => ({
      id: CAP,
      user_id: USER,
      lang: "es",
      source: "share_text",
      raw_text: over.text === undefined ? "Me quedé en blanco." : over.text,
      image_path: over.image ?? null,
      status: over.status ?? "analyzing",
    }),
    loadProfile: async (_u, lang) => {
      profileLangs.push(lang);
      return { level: lang === "es" ? "A2" : "C1", native_lang: "ko", auto_save: over.autoSave ?? false };
    },
    findSaved: async (_u, _l, keys) => {
      lookups.push(keys);
      return (over.saved ?? []).filter((s) => keys.includes(s.norm_key)).map((s) => ({
        expression_id: "e1",
        text: s.norm_key,
        norm_key: s.norm_key,
        senses: [{ id: s.senseId, meaning: s.meaning }],
      }));
    },
    loadImage: async (path) => ({ data: "AAAA", mediaType: path.endsWith(".heic") ? "image/heic" : "image/jpeg" }),
    claude: async (req) => {
      calls.push(req);
      if (over.throwLlm) throw over.throwLlm;
      const json = req.effort === "low" ? over.matchOutput : over.output;
      return { json, model: "claude-haiku-5-5", stopReason: "end_turn", usage: null };
    },
    insertCandidates: async (rows) => {
      inserted.push(...rows);
      return rows.map((_, i) => `cand-${i}`);
    },
    finish: async (_id, patch) => {
      finished.push(patch);
    },
    autoConfirm: async (_u, _c, ids, discard) => {
      confirmed.push({ ids, discard });
    },
  };
  return { deps, calls, inserted, finished, confirmed, lookups, profileLangs };
}

Deno.test("text capture → candidates + done (effort high, schema, existing senses in prompt)", async () => {
  const t = setup({
    output: {
      source_text: "Me quedé en blanco.",
      candidates: [cand("quedé en blanco", { base_form: "quedarse en blanco" })],
    },
    saved: [{ norm_key: "blanco", senseId: SAVED_SENSE, meaning: "하얀" }],
  });
  assertEquals(await runAnalysis(t.deps, CAP), "done");
  assertEquals(t.calls.length, 1);
  assertEquals(t.calls[0].effort, "high");
  assert(JSON.stringify(t.calls[0].content).includes(`sense_id=${SAVED_SENSE}`), "existing sense listed");
  assert(t.lookups[0].includes("me quedé en blanco"), "4-gram lookup, accent kept");
  assertEquals(t.inserted.length, 1);
  assertEquals(t.inserted[0].base_form, "quedarse en blanco");
  assertEquals((t.inserted[0].quiz_seed as unknown[]).length, 1);
  assertEquals(t.finished[0].status, "done");
  assertEquals(t.finished[0].prompt_version, "extract-v1+match-v1");
  assertEquals(t.confirmed.length, 0);
});

Deno.test("level comes from the capture's language (user_languages, migration v2)", async () => {
  const t = setup({ output: { source_text: "Me quedé en blanco.", candidates: [cand("quedé en blanco")] } });
  assertEquals(await runAnalysis(t.deps, CAP), "done");
  assertEquals(t.profileLangs, ["es"]);
  assert(JSON.stringify(t.calls[0]).includes("CEFR A2"), "prompt uses the es level, not another language's");
});

Deno.test("hallucinated matched_sense_id is dropped; two in_context senses → only first", async () => {
  const t = setup({
    output: {
      source_text: "x",
      candidates: [cand("banco", { senses: [sense("은행", true, "not-a-real-id"), sense("벤치", true)] })],
    },
  });
  await runAnalysis(t.deps, CAP);
  const s = t.inserted[0].senses;
  assertEquals(s[0].matched_sense_id, null);
  assertEquals(s.map((x) => x.in_context), [true, false]);
});

Deno.test("all recommended candidates already saved → auto re-save, duplicate", async () => {
  const t = setup({
    output: { source_text: "x", candidates: [cand("blanco", { senses: [sense("하얀", true, SAVED_SENSE)] })] },
    saved: [{ norm_key: "blanco", senseId: SAVED_SENSE, meaning: "하얀" }],
  });
  assertEquals(await runAnalysis(t.deps, CAP), "duplicate");
  assertEquals(t.confirmed, [{ ids: ["cand-0"], discard: true }]);
  assertEquals(t.finished[0].status, "duplicate");
});

Deno.test("auto_save on → recommended saved, others stay for review", async () => {
  const t = setup({
    autoSave: true,
    output: {
      source_text: "x",
      candidates: [cand("quedé en blanco"), cand("me", { recommended: false, is_easy: true })],
    },
  });
  assertEquals(await runAnalysis(t.deps, CAP), "done");
  assertEquals(t.confirmed, [{ ids: ["cand-0"], discard: false }]);
});

Deno.test("inflected form missed by n-gram → second low-effort match call", async () => {
  const t = setup({
    text: "Ayer me quedé en blanco.",
    output: {
      source_text: "x",
      candidates: [cand("quedé en blanco", { base_form: "quedarse en blanco" })],
    },
    saved: [{ norm_key: "quedarse en blanco", senseId: SAVED_SENSE, meaning: "머리가 하얘지다" }],
    matchOutput: { matches: [{ key: "0:0", sense_id: SAVED_SENSE }] },
  });
  assertEquals(await runAnalysis(t.deps, CAP), "duplicate");
  assertEquals(t.calls.map((c) => c.effort), ["high", "low"]);
  assertEquals(t.inserted[0].senses[0].matched_sense_id, SAVED_SENSE);
});

Deno.test("match call cannot invent a sense id", async () => {
  const t = setup({
    output: { source_text: "x", candidates: [cand("quedé en blanco", { base_form: "quedarse en blanco" })] },
    saved: [{ norm_key: "quedarse en blanco", senseId: SAVED_SENSE, meaning: "머리가 하얘지다" }],
    matchOutput: { matches: [{ key: "0:0", sense_id: "made-up" }] },
  });
  assertEquals(await runAnalysis(t.deps, CAP), "done");
  assertEquals(t.inserted[0].senses[0].matched_sense_id, null);
});

Deno.test("no expressions → failed no_expressions", async () => {
  const t = setup({ output: { source_text: "", candidates: [] } });
  assertEquals(await runAnalysis(t.deps, CAP), "failed");
  assertEquals(t.finished[0].error, "no_expressions");
});

Deno.test("LLM error → failed with llm_ code, raw output kept null", async () => {
  const t = setup({ throwLlm: new LlmError("http_529") });
  assertEquals(await runAnalysis(t.deps, CAP), "failed");
  assertEquals(t.finished[0].error, "llm_http_529");
});

Deno.test("image capture: image block first, no pre-lookup; heic is refused", async () => {
  const t = setup({ text: null, image: `${USER}/${CAP}.jpg`, output: { source_text: "x", candidates: [cand("a")] } });
  await runAnalysis(t.deps, CAP);
  assertEquals(t.calls[0].content[0].type, "image");
  assert(t.calls[0].system.includes("screenshot"));
  assertEquals(t.lookups.length, 1, "only the post-extraction lookup");

  const h = setup({ text: null, image: `${USER}/${CAP}.heic`, output: { source_text: "x", candidates: [] } });
  assertEquals(await runAnalysis(h.deps, CAP), "failed");
  assertEquals(h.finished[0].error, "unsupported_image_type");
  assertEquals(h.calls.length, 0);
});

Deno.test("not analyzing (already done / retried twice) → skipped", async () => {
  const t = setup({ status: "done" });
  assertEquals(await runAnalysis(t.deps, CAP), "skipped");
  assertEquals(t.calls.length, 0);
});
