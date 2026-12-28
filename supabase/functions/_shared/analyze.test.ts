// analyze 단위 테스트 — DB·Anthropic 없이 가짜 의존성으로
//   deno test --config capture/deno.json _shared/
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import {
  type AnalyzeDeps,
  type CandidateInsert,
  chunkKeys,
  createAnalyzeDeps,
  type FinishPatch,
  runAnalysis,
  SupersededError,
} from "./analyze.ts";
import type { ClaudeRequest } from "./anthropic.ts";
import { LlmError } from "./anthropic.ts";

const CAP = "c0000000-0000-0000-0000-000000000001";
const RUN = "2026-12-27T00:00:00.123456+00:00";
const USER = "aaaaaaaa-0000-0000-0000-000000000001";
const SAVED_SENSE = "50000000-0000-0000-0000-000000000001";

// extract_v12 출력 모양 (v3와 같음: v2 + language·proper_noun)
const NULL_GRAMMAR = {
  gender: null,
  article: null,
  plural: null,
  verb_class: null,
  adj_class: null,
  measure_word: null,
};
function sense(
  meaning: string,
  inContext: boolean,
  matched: string | null = null,
  extra: Record<string, unknown> = {},
) {
  return {
    meaning,
    reading: null,
    cefr: "B1",
    grammar: NULL_GRAMMAR,
    tip: null,
    in_context: inContext,
    matched_sense_id: matched,
    ...extra,
  };
}

function cand(expression: string, opts: Partial<Record<string, unknown>> = {}) {
  return {
    context_id: "c1",
    expression,
    proper_noun: false,
    base_form: null,
    kind: "phrase",
    pos: "phrase",
    recommended: true,
    is_easy: false,
    senses: [sense("머리가 하얘지다", true)],
    ...opts,
  };
}

const CONTEXTS = [{ id: "c1", text: "Me quedé en blanco.", translation: "머리가 하얘졌어.", is_truncated: false }];

function setup(over: {
  text?: string | null;
  image?: string | null;
  status?: string;
  output?: unknown;
  matchOutput?: unknown;
  saved?: { norm_key: string; senseId: string; meaning: string }[];
  autoSave?: boolean;
  throwLlm?: Error;
  throwMatch?: Error;
  /** 분석하는 동안 지웠거나 검토를 끝냄 */
  closed?: boolean;
  /** 분석하는 동안 저장된 뜻을 지움 */
  removed?: boolean;
  /** 학습 언어별 레벨 (기본 es A2) */
  levels?: Record<string, string>;
} = {}) {
  const calls: ClaudeRequest[] = [];
  const inserted: CandidateInsert[] = [];
  const finished: FinishPatch[] = [];
  const confirmed: { ids: string[]; discard: boolean }[] = [];
  const lookups: string[][] = [];
  const languageSet: string[] = [];
  const lookupLangs: (string | null)[] = [];
  const deps: AnalyzeDeps = {
    loadCapture: async () => ({
      id: CAP,
      user_id: USER,
      lang: "es",
      source: "share_text",
      raw_text: over.text === undefined ? "Me quedé en blanco." : over.text,
      image_path: over.image ?? null,
      status: over.status ?? "analyzing",
      analysis_started_at: RUN,
    }),
    loadProfile: async () => ({
      level: "C1",
      levels: over.levels ?? { es: "A2" },
      native_lang: "ko",
      auto_save: over.autoSave ?? false,
    }),
    findSaved: async (_u, l, keys) => {
      lookups.push(keys);
      lookupLangs.push(l);
      if (l && l !== "es") return []; // 저장된 것은 모두 es
      return (over.saved ?? []).filter((s) => keys.includes(s.norm_key)).map((s) => ({
        expression_id: "e1",
        lang: "es",
        text: s.norm_key,
        norm_key: s.norm_key,
        senses: [{ id: s.senseId, meaning: s.meaning }],
      }));
    },
    loadImage: async (path) => ({ data: "AAAA", mediaType: path.endsWith(".heic") ? "image/heic" : "image/jpeg" }),
    claude: async (req) => {
      calls.push(req);
      if (over.throwLlm) throw over.throwLlm;
      if (over.throwMatch && req.effort === "low") throw over.throwMatch;
      const raw = req.effort === "low" ? over.matchOutput : over.output;
      const json = req.effort !== "low" && raw
        // deno-lint-ignore no-explicit-any
        ? { language: "es", ...(!(raw as any).contexts ? { contexts: CONTEXTS } : {}), ...(raw as object) }
        : raw;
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
    isOpen: async () => !over.closed,
    liveSenses: async (ids) => new Set(over.removed ? [] : ids),
    setLanguage: async (_u, _c, lang) => {
      languageSet.push(lang);
    },
  };
  return { deps, calls, inserted, finished, confirmed, lookups, lookupLangs, languageSet };
}

Deno.test("text capture → candidates + done (effort high, schema, existing senses in prompt)", async () => {
  const t = setup({
    output: {
      source_text: "Me quedé en blanco.",
      candidates: [
        cand("quedé en blanco", { base_form: "quedarse en blanco", topic: "none", slang: true }),
        cand("sin tags"),
      ],
    },
    saved: [{ norm_key: "blanco", senseId: SAVED_SENSE, meaning: "하얀" }],
  });
  assertEquals(await runAnalysis(t.deps, CAP), "done");
  assertEquals(t.calls.length, 1);
  assertEquals(t.calls[0].effort, "high");
  // 긴 글은 생각하는 토큰까지 2만 가까이 쓴다. 16000이면 가끔 잘려 실패했다
  assertEquals(t.calls[0].maxTokens, 24000);
  assertEquals(t.calls[0].log?.fn, "analyze");
  assertEquals(t.calls[0].log?.captureId, CAP);
  assert(JSON.stringify(t.calls[0].content).includes(`sense_id=${SAVED_SENSE}`), "existing sense listed");
  assert(t.lookups[0].includes("me quedé en blanco"), "4-gram lookup, accent kept");
  assertEquals(t.inserted.map((x) => x.tags), [["slang"], null], "제안한 태그, 답이 없으면 null");
  assertEquals(t.inserted[0].base_form, "quedarse en blanco");
  assertEquals(t.inserted[0].kind, "phrase");
  assertEquals(t.inserted[0].context_sentence, "Me quedé en blanco.");
  assertEquals(t.inserted[0].context_translation, "머리가 하얘졌어.");
  assert(!("quiz_seed" in t.inserted[0]), "#28: no quiz seeds from analyze");
  assertEquals(t.finished[0].status, "done");
  assertEquals(t.finished[0].prompt_version, "extract-v12+match-v1");
  assertEquals(t.lookupLangs[0], null, "pre-lookup across all languages (language not known yet)");
  assertEquals(t.languageSet, [], "same language → capture.lang unchanged");
  assertEquals(t.confirmed.length, 0);
});

Deno.test("levels of every learning language go into the prompt (user_languages)", async () => {
  const t = setup({
    levels: { es: "A2", en: "B2" },
    output: { source_text: "Me quedé en blanco.", candidates: [cand("quedé en blanco")] },
  });
  assertEquals(await runAnalysis(t.deps, CAP), "done");
  assert(t.calls[0].system.includes("Spanish (es) at CEFR A2"));
  assert(t.calls[0].system.includes("English (en) at CEFR B2"));
});

Deno.test("v3: detected language differs from the chosen one → capture.lang changes, post-lookup in that language", async () => {
  const t = setup({
    text: "It was ostensibly fine.",
    output: {
      language: "en",
      source_text: "It was ostensibly fine.",
      contexts: [{ id: "c1", text: "It was ostensibly fine.", translation: "겉으로는 괜찮았다.", is_truncated: false }],
      candidates: [cand("ostensibly", { kind: "word", pos: "adverb" })],
    },
  });
  assertEquals(await runAnalysis(t.deps, CAP), "done");
  assertEquals(t.languageSet, ["en"]);
  assertEquals(t.lookupLangs, [null, "en"]);
  // deno-lint-ignore no-explicit-any
  assertEquals((t.finished[0].llm_output as any).detected_language, { from: "es", to: "en" });
});

Deno.test("v3: unsupported language → failed unsupported_language", async () => {
  const t = setup({
    output: { language: "other", source_text: "Bonjour !", contexts: [], candidates: [cand("bonjour")] },
  });
  assertEquals(await runAnalysis(t.deps, CAP), "failed");
  assertEquals(t.finished[0].error, "unsupported_language");
  // 글자가 없는 화면은 언어 문제가 아님
  const blank = setup({ output: { language: "other", source_text: "", contexts: [], candidates: [] } });
  await runAnalysis(blank.deps, CAP);
  assertEquals(blank.finished[0].error, "no_expressions");
});

Deno.test("v3: a saved sense from another language cannot be matched", async () => {
  const t = setup({
    output: {
      language: "en",
      source_text: "x",
      candidates: [cand("blanco", { senses: [sense("하얀", true, SAVED_SENSE)] })],
    },
    saved: [{ norm_key: "blanco", senseId: SAVED_SENSE, meaning: "하얀" }], // es
  });
  await runAnalysis(t.deps, CAP);
  assertEquals(t.inserted[0].senses[0].matched_sense_id, null);
});

Deno.test("v3: sentence-initial capital lowered; proper nouns, acronyms and I kept", async () => {
  const t = setup({
    levels: { en: "B1" },
    text: "Ostensibly, NASA and Paris agree. I'm in.",
    output: {
      language: "en",
      source_text: "x",
      candidates: [
        cand("Ostensibly", { base_form: "Ostensibly" }),
        cand("Paris", { proper_noun: true }),
        cand("NASA"),
        cand("I'm in"),
        cand("Pull over", { base_form: "Pull over" }),
        cand("¿Qué tal"),
      ],
    },
  });
  await runAnalysis(t.deps, CAP);
  assertEquals(t.inserted.map((c) => [c.expression, c.base_form]), [
    ["ostensibly", null],
    ["Paris", null],
    ["NASA", null],
    ["I'm in", null],
    ["pull over", null],
    ["¿qué tal", null],
  ]);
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

for (const autoSave of [false, true]) {
  Deno.test(`a sense removed during the analysis is not saved again (auto_save ${autoSave})`, async () => {
    const t = setup({
      autoSave,
      removed: true,
      output: {
        source_text: "x",
        candidates: [cand("blanco", { senses: [sense("하얀", true, SAVED_SENSE)] }), cand("examen")],
      },
      saved: [{ norm_key: "blanco", senseId: SAVED_SENSE, meaning: "하얀" }],
    });
    assertEquals(await runAnalysis(t.deps, CAP), "done");
    assertEquals(t.confirmed, autoSave ? [{ ids: ["cand-1"], discard: false }] : []);
  });
}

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
  assertEquals(t.calls.map((c) => c.log?.fn), ["analyze", "sense_match"]);
  assertEquals(t.inserted[0].senses[0].matched_sense_id, SAVED_SENSE);
});

for (const code of ["user_budget_exceeded", "invalid_json", "timeout"]) {
  Deno.test(`matching failed (${code}) → the extracted expressions are kept`, async () => {
    const t = setup({
      output: { source_text: "x", candidates: [cand("quedé en blanco", { base_form: "quedarse en blanco" })] },
      saved: [{ norm_key: "quedarse en blanco", senseId: SAVED_SENSE, meaning: "말문이 막히다" }],
      throwMatch: new LlmError(code, "x"),
    });
    assertEquals(await runAnalysis(t.deps, CAP), "done");
    assertEquals(t.inserted.length, 1);
  });
}

Deno.test("match call cannot invent a sense id", async () => {
  const t = setup({
    output: { source_text: "x", candidates: [cand("quedé en blanco", { base_form: "quedarse en blanco" })] },
    saved: [{ norm_key: "quedarse en blanco", senseId: SAVED_SENSE, meaning: "말문이 막히다" }],
    matchOutput: { matches: [{ key: "0:0", sense_id: "made-up" }] },
  });
  assertEquals(await runAnalysis(t.deps, CAP), "done");
  assertEquals(t.inserted[0].senses[0].matched_sense_id, null);
});

for (const code of ["user_budget_exceeded", "timeout"]) {
  Deno.test(`matching failed (${code}) but the meaning is spelled the same → already saved`, async () => {
    const t = setup({
      output: {
        source_text: "x",
        candidates: [
          cand("quedé en blanco", {
            base_form: "quedarse en blanco",
            senses: [sense("멍해지다, 머리가 하얘지다", true)],
          }),
        ],
      },
      saved: [{ norm_key: "quedarse en blanco", senseId: SAVED_SENSE, meaning: "머리가 하얘지다" }],
      throwMatch: new LlmError(code, "x"),
    });
    assertEquals(await runAnalysis(t.deps, CAP), "duplicate");
    assertEquals(t.inserted[0].senses[0].matched_sense_id, SAVED_SENSE);
  });
}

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

Deno.test("superseded while analyzing → skipped, nothing finished or confirmed", async () => {
  const t = setup({ output: { source_text: "x", candidates: [cand("quedé en blanco")] }, autoSave: true });
  const runs: (string | undefined)[] = [];
  t.deps.insertCandidates = async (_rows, run) => {
    runs.push(run);
    throw new SupersededError();
  };
  assertEquals(await runAnalysis(t.deps, CAP), "skipped");
  assertEquals([runs, t.finished.length, t.confirmed.length], [[RUN], 0, 0]);
});

/** captures 1행과 candidates를 메모리에 둔 가짜 클라이언트. beforeCheck: 후보를 넣은 뒤 확인하기 전에 끼어드는 일 */
function memoryDb(startedAt: string, beforeCheck = () => {}) {
  const cap = { status: "analyzing", analysis_started_at: startedAt } as Record<string, unknown>;
  let cands: { id: string; position: number }[] = [];
  const from = (table: string) => {
    let op = "select", body: unknown;
    const eq: Record<string, unknown> = {};
    const q = {
      select: () => q,
      insert: (b: unknown) => (op = "insert", body = b, q),
      update: (b: unknown) => (op = "update", body = b, q),
      delete: () => (op = "delete", q),
      eq: (k: string, v: unknown) => (eq[k] = v, q),
      in: (k: string, v: unknown) => (eq[k] = v, q),
      maybeSingle: () => q,
      then: (ok: (r: unknown) => void) => {
        let data: unknown = null;
        if (table === "candidates" && op === "insert") {
          data = (body as CandidateInsert[]).map((r) => ({
            id: `n${cands.length + r.position}`,
            position: r.position,
          }));
          cands = cands.concat(data as typeof cands);
        } else if (table === "candidates") {
          cands = cands.filter((c) => !(eq.id as string[]).includes(c.id));
        } else if (op === "select") {
          beforeCheck();
          data = { ...cap };
        } else if (Object.entries(eq).every(([k, v]) => k === "id" || cap[k] === v)) Object.assign(cap, body);
        ok({ data, error: null });
      },
    };
    return q;
  };
  const deps = createAnalyzeDeps({ from } as unknown as Parameters<typeof createAnalyzeDeps>[0], async () => {
    throw new Error("unused");
  });
  return { deps, cap, count: () => cands.length };
}

Deno.test("a late analysis leaves no candidates and cannot finish the new one", async () => {
  const rows = [0, 1].map((position) => ({ capture_id: CAP, position }) as CandidateInsert);
  const done = { status: "done", error: null } as FinishPatch;

  const ok = memoryDb(RUN);
  assertEquals((await ok.deps.insertCandidates(rows, RUN)).length, 2);
  await ok.deps.finish(CAP, done, RUN);
  assertEquals([ok.count(), ok.cap.status], [2, "done"]);

  const late = memoryDb(RUN, () => late.cap.analysis_started_at = "2026-12-27T00:03:00+00:00");
  let error: unknown;
  await late.deps.insertCandidates(rows, RUN).catch((e) => error = e);
  await late.deps.finish(CAP, done, RUN);
  assert(error instanceof SupersededError);
  assertEquals([late.count(), late.cap.status], [0, "analyzing"]);
});

Deno.test("not analyzing (already done / retried twice) → skipped", async () => {
  const t = setup({ status: "done" });
  assertEquals(await runAnalysis(t.deps, CAP), "skipped");
  assertEquals(t.calls.length, 0);
});

Deno.test("extract_v12: per-sense grammar/reading/tip kept, truncated context, unknown context_id falls back", async () => {
  const t = setup({
    output: {
      source_text: "…la capital del",
      contexts: [{ id: "c1", text: "…la capital del", translation: "…의 수도", is_truncated: true }],
      candidates: [
        cand("capital", {
          context_id: "c9",
          kind: "word",
          pos: "noun",
          senses: [
            sense("수도", true, null, { cefr: "A2", grammar: { ...NULL_GRAMMAR, gender: "f", article: "la" } }),
            sense("자본", false, null, {
              cefr: "B1",
              grammar: { ...NULL_GRAMMAR, gender: "m", article: "el" },
              tip: "el capital",
            }),
          ],
        }),
      ],
    },
  });
  assertEquals(await runAnalysis(t.deps, CAP), "done");
  const c = t.inserted[0];
  assertEquals(c.context_truncated, true);
  assertEquals(c.context_sentence, "…la capital del");
  assertEquals(c.senses.map((s) => [s.cefr, s.grammar.article, s.reading]), [["A2", "la", null], ["B1", "el", null]]);
  assertEquals(c.senses[1].tip, "el capital");
  // deno-lint-ignore no-explicit-any
  assert(((t.finished[0].llm_output as any).warnings as string[]).includes("unknown_context_id:c9"));
});

Deno.test("dismissed or reviewed while analyzing → nothing is saved", async () => {
  const auto = setup({
    autoSave: true,
    closed: true,
    output: { source_text: "x", candidates: [cand("quedé en blanco")] },
  });
  assertEquals(await runAnalysis(auto.deps, CAP), "done");
  assertEquals(auto.confirmed, []);
});

Deno.test("findSaved: long Japanese text is looked up in short requests", async () => {
  const sizes: number[] = [];
  const from = () => {
    const q: Record<string, unknown> = {
      select: () => q,
      eq: () => q,
      is: () => q,
      in: (_: string, keys: string[]) => (sizes.push(encodeURIComponent(keys.join(",")).length), q),
      then: (ok: (v: unknown) => void) => ok({ data: [], error: null }),
    };
    return q;
  };
  const deps = createAnalyzeDeps({ from } as unknown as Parameters<typeof createAnalyzeDeps>[0], async () => {
    throw new Error("unused");
  });
  await deps.findSaved("u", "ja", Array.from({ length: 400 }, () => "読み書き"));
  assert(Math.max(...sizes) < 6000, String(sizes));
  // 한국어 해설이 많은 글은 네 낱말 묶음이라 키 하나가 훨씬 길다
  sizes.length = 0;
  const ko = Array.from({ length: 400 }, (_, i) => `${i}번째 분위기를 부드럽게 만들곤`);
  await deps.findSaved("u", "en", ko);
  assert(Math.max(...sizes) < 6000, String(sizes));
  assertEquals(chunkKeys(ko).flat(), ko);
  assertEquals(chunkKeys([]), []);
});
