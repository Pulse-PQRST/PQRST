import { deepStrictEqual as assertEquals, ok as assert, rejects } from "node:assert";
import { type LlmCallRow, type LlmLedger, metered, usageTokens } from "./llm.ts";
import { type CallClaude, LlmError } from "./anthropic.ts";

function fakeLedger(spent = 0, budget: number | null = 1) {
  const rows: LlmCallRow[] = [];
  let checks = 0;
  const ledger: LlmLedger = {
    budgetStatus: () => {
      checks++;
      return Promise.resolve({ spent, budget });
    },
    record: (r) => {
      rows.push(r);
      return Promise.resolve();
    },
  };
  return { ledger, rows, checks: () => checks };
}

const req = {
  system: "s",
  content: [{ type: "text" as const, text: "t" }],
  schema: {},
  effort: "medium" as const,
  maxTokens: 100,
  log: { fn: "analyze" as const, userId: "u1", captureId: "c1", promptVersion: "extract_v2" },
};

Deno.test("usageTokens maps Anthropic usage (cache fields) and ignores junk", () => {
  assertEquals(
    usageTokens({ input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 3, cache_creation_input_tokens: 2 }),
    { input_tokens: 10, output_tokens: 5, cache_read_tokens: 3, cache_write_tokens: 2 },
  );
  assertEquals(usageTokens(null), { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0 });
});

Deno.test("metered: success records tokens, latency, meta", async () => {
  const { ledger, rows } = fakeLedger();
  let t = 1000;
  const base: CallClaude = () => {
    t += 4200;
    return Promise.resolve({
      json: {},
      model: "claude-haiku-5-5",
      stopReason: "end_turn",
      usage: { input_tokens: 1200, output_tokens: 300 },
    });
  };
  await metered(base, ledger, { now: () => t })(req);
  assertEquals(rows.length, 1);
  const r = rows[0];
  assert(
    r.ok && r.fn === "analyze" && r.user_id === "u1" && r.capture_id === "c1" && r.prompt_version === "extract_v2",
  );
  assertEquals([r.input_tokens, r.output_tokens, r.latency_ms, r.effort], [1200, 300, 4200, "medium"]);
});

Deno.test("metered: failure is recorded with error code (and usage if the API answered)", async () => {
  const { ledger, rows } = fakeLedger();
  const err = new LlmError("max_tokens");
  err.usage = { input_tokens: 50, output_tokens: 100 };
  err.model = "claude-haiku-5-5";
  const base: CallClaude = () => Promise.reject(err);
  await rejects(metered(base, ledger)(req), (e) => e === err);
  assertEquals(rows.length, 1);
  assert(!rows[0].ok && rows[0].error_code === "max_tokens" && rows[0].output_tokens === 100);
});

Deno.test("metered: over budget → budget_exceeded, LLM not called", async () => {
  const { ledger, rows } = fakeLedger(1.2, 1);
  let called = false;
  const base: CallClaude = () => {
    called = true;
    return Promise.reject(new Error("should not be called"));
  };
  await rejects(metered(base, ledger)(req), (e) => e instanceof LlmError && e.code === "budget_exceeded");
  assert(!called && rows.length === 0);
});

Deno.test("metered: budget 0 blocks; null budget means no cap; ledger errors don't block calls", async () => {
  await rejects(
    metered(() => Promise.reject(new Error("x")), fakeLedger(0, 0).ledger)(req),
    (e) => e instanceof LlmError && e.code === "budget_exceeded",
  );
  const ok: CallClaude = () => Promise.resolve({ json: { a: 1 }, model: "m", stopReason: null, usage: null });
  assertEquals((await metered(ok, fakeLedger(999, null).ledger)(req)).json, { a: 1 });
  const broken: LlmLedger = {
    budgetStatus: () => Promise.reject(new Error("db down")),
    record: () => Promise.reject(new Error("db down")),
  };
  assertEquals((await metered(ok, broken)(req)).json, { a: 1 });
});
