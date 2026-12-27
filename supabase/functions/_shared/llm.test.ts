import { deepStrictEqual as assertEquals, ok as assert, rejects } from "node:assert";
import {
  checkBudget,
  createLedger,
  type LlmCallRow,
  type LlmLedger,
  metered,
  type Reservation,
  usageTokens,
} from "./llm.ts";
import { type CallClaude, LlmError } from "./anthropic.ts";

function fakeLedger(blocked: Reservation["blocked"] = null) {
  const rows: LlmCallRow[] = [];
  const reserved: { userId: string | null; inputTokens: number; outputTokens: number }[] = [];
  const released: string[] = [];
  const ledger: LlmLedger = {
    reserve: (r) => {
      reserved.push(r);
      return Promise.resolve({ hold: blocked ? null : `h${reserved.length}`, blocked });
    },
    record: (r) => {
      rows.push(r);
      return Promise.resolve();
    },
    release: (h) => {
      released.push(h);
      return Promise.resolve();
    },
  };
  return { ledger, rows, reserved, released };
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
  const { ledger, rows, released } = fakeLedger();
  const err = new LlmError("max_tokens");
  err.usage = { input_tokens: 50, output_tokens: 100 };
  err.model = "claude-haiku-5-5";
  const base: CallClaude = () => Promise.reject(err);
  await rejects(metered(base, ledger)(req), (e) => e === err);
  assertEquals(rows.length, 1);
  assert(!rows[0].ok && rows[0].error_code === "max_tokens" && rows[0].output_tokens === 100);
  assertEquals(released, ["h1"]);
});

Deno.test("metered: over budget → LLM not called, 전체와 한 사람을 다른 코드로", async () => {
  for (
    const [blocked, code] of [
      ["total", "budget_exceeded"],
      ["user", "user_budget_exceeded"],
      ["consent", "consent_required"],
    ] as const
  ) {
    const { ledger, rows } = fakeLedger(blocked);
    let called = false;
    const base: CallClaude = () => {
      called = true;
      return Promise.reject(new Error("should not be called"));
    };
    await rejects(metered(base, ledger)(req), (e) => e instanceof LlmError && e.code === code);
    assert(!called && rows.length === 0);
  }
});

const ok: CallClaude = () => Promise.resolve({ json: { a: 1 }, model: "m", stopReason: null, usage: null });

Deno.test("metered: 가장 비쌀 때의 금액을 사용자 앞으로 잡고, 기록한 뒤 푼다", async () => {
  const { ledger, reserved, released } = fakeLedger();
  const image = { type: "image" as const, source: { type: "base64" as const, media_type: "image/png", data: "x" } };
  await metered(ok, ledger)({ ...req, system: "가나", content: [{ type: "text", text: "abc" }, image] });
  // 가나 4 + abc 3 + 스키마 "{}" 2 + 사진 5000
  assertEquals([reserved[0].userId, reserved[0].inputTokens, reserved[0].outputTokens], ["u1", 5009, 100]);
  assertEquals(released, ["h1"]);
});

Deno.test("metered: 한도를 확인하지 못하면 부르지 않고, 기록만 실패하면 결과는 준다", async () => {
  const down = () => Promise.reject(new Error("db down"));
  let called = false;
  const base: CallClaude = (r) => {
    called = true;
    return ok(r);
  };
  await rejects(
    metered(base, { ...fakeLedger().ledger, reserve: down })(req),
    (e) => e instanceof LlmError && e.code === "budget_unavailable",
  );
  assert(!called);
  const { ledger, released } = fakeLedger();
  assertEquals((await metered(base, { ...ledger, record: down })(req)).json, { a: 1 });
  assertEquals(released, []); // 비용을 남기지 못했으니 잡아 둔 금액은 그대로 둔다
});

Deno.test("checkBudget: 잡아 본 금액은 바로 풀고, 한도를 넘으면 이유를 던진다", async () => {
  const amount = { userId: "u1", inputTokens: 10, outputTokens: 20 };
  const open = fakeLedger();
  await checkBudget(open.ledger, amount);
  assertEquals(open.reserved, [amount]);
  assertEquals(open.released, ["h1"]);
  assertEquals(open.rows, []);
  const full = fakeLedger("user");
  await rejects(checkBudget(full.ledger, amount), (e) => e instanceof LlmError && e.code === "user_budget_exceeded");
  assertEquals(full.released, []);
});

Deno.test("ledger: 부르는 사이 계정이 지워지면 주인 없이 기록한다", async () => {
  const rows: { user_id: string | null }[] = [];
  const admin = {
    from: () => ({
      insert: (row: { user_id: string | null }) => {
        rows.push(row);
        return Promise.resolve({ error: row.user_id ? { code: "23503" } : null });
      },
    }),
  };
  // deno-lint-ignore no-explicit-any
  await createLedger(admin as any).record({ user_id: "gone", fn: "define" } as any);
  assertEquals(rows.map((r) => r.user_id), ["gone", null]);
});
