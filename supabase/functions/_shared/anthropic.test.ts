// deno test supabase/functions/_shared/
import { deepStrictEqual as assertEquals, rejects } from "node:assert";
import { callClaude, type ClaudeRequest, LlmError } from "./anthropic.ts";
import { SCHEMA } from "./prompts/extract_v13.ts";

const req: ClaudeRequest = { system: "s", content: [], schema: {}, effort: "low", maxTokens: 10 };
const ok = () => Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", model: "m" });

function client(answers: (() => Response | Promise<Response>)[]) {
  let calls = 0;
  const fetchImpl = ((_url: string, init: RequestInit) => {
    const answer = answers[calls++];
    return Promise.race([
      answer(),
      new Promise<never>((_, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason))),
    ]);
  }) as unknown as typeof fetch;
  return { run: (r = req) => callClaude(r, { key: "k", model: "m", fetchImpl }), calls: () => calls };
}

Deno.test("a call that timed out is not tried again; a dropped connection is", async () => {
  let open: ReturnType<typeof setTimeout>;
  const slow = client([() => new Promise<Response>((r) => open = setTimeout(() => r(ok()), 5000)), ok]);
  await rejects(slow.run({ ...req, timeoutMs: 20 }), (e) => e instanceof LlmError && e.code === "timeout");
  clearTimeout(open!);
  assertEquals(slow.calls(), 1);

  // 머리말만 오고 본문이 멈춘 응답도 시간 초과다
  const stalled = client([
    () => ({ ok: true, status: 200, json: () => Promise.reject(new DOMException("t", "TimeoutError")) }) as Response,
    ok,
  ]);
  await rejects(stalled.run(), (e) => e instanceof LlmError && e.code === "timeout");
  assertEquals(stalled.calls(), 1);

  const dropped = client([() => Promise.reject(new TypeError("reset")), ok]);
  assertEquals((await dropped.run()).json, {});
  assertEquals(dropped.calls(), 2);
});

Deno.test("callClaude sends effort + json schema and parses the text block", async () => {
  let sent: Record<string, unknown> = {};
  const fakeFetch = (async (_url: string, init: RequestInit) => {
    sent = JSON.parse(init.body as string);
    return Response.json({
      model: "claude-haiku-5-5",
      stop_reason: "end_turn",
      content: [{ type: "thinking", thinking: "…" }, { type: "text", text: '{"source_text":"x","candidates":[]}' }],
    });
  }) as unknown as typeof fetch;
  const r = await callClaude(
    { system: "s", content: [{ type: "text", text: "t" }], schema: SCHEMA, effort: "high", maxTokens: 100 },
    { key: "k", model: "claude-haiku-5-5", fetchImpl: fakeFetch },
  );
  assertEquals(r.json, { source_text: "x", candidates: [] });
  // deno-lint-ignore no-explicit-any
  const oc = sent.output_config as any;
  assertEquals(oc.effort, "high");
  assertEquals(oc.format.type, "json_schema");
  assertEquals(sent.model, "claude-haiku-5-5");
});

Deno.test("callClaude retries once on 529, then gives up", async () => {
  let n = 0;
  const fakeFetch = (async () => {
    n++;
    return new Response("overloaded", { status: 529 });
  }) as unknown as typeof fetch;
  let code = "";
  try {
    await callClaude(
      { system: "s", content: [], schema: {}, effort: "low", maxTokens: 10 },
      { key: "k", model: "m", fetchImpl: fakeFetch },
    );
  } catch (e) {
    code = (e as { code: string }).code;
  }
  assertEquals([n, code], [2, "http_529"]);
});
