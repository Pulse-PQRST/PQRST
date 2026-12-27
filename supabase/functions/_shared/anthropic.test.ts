// deno test supabase/functions/_shared/
import { deepStrictEqual as assertEquals, rejects } from "node:assert";
import { callClaude, type ClaudeRequest, LlmError } from "./anthropic.ts";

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
