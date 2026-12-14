import assert from "node:assert/strict";
import { CORS_HEADERS, withCors } from "./cors.ts";

const URL_ = "http://localhost/functions/v1/capture";

Deno.test("preflight: 204 + 허용 헤더, 핸들러는 부르지 않음", async () => {
  let called = false;
  const h = withCors({
    fetch: () => {
      called = true;
      return new Response("x");
    },
  });
  const res = await h.fetch(
    new Request(URL_, {
      method: "OPTIONS",
      headers: { origin: "https://pqrst.vercel.app", "access-control-request-method": "POST" },
    }),
  );
  assert.equal(res.status, 204);
  assert.equal(called, false);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  const allowed = res.headers.get("access-control-allow-headers")!.split(",").map((s) => s.trim());
  for (const h of ["apikey", "authorization", "content-type", "x-client-info", "x-capture-token"]) {
    assert.ok(allowed.includes(h), h);
  }
  assert.match(res.headers.get("access-control-allow-methods")!, /POST/);
});

Deno.test("일반 응답: 상태·본문·원래 헤더 유지 + CORS 헤더", async () => {
  const h = withCors({ fetch: () => Response.json({ error: "unauthorized" }, { status: 401 }) });
  const res = await h.fetch(new Request(URL_, { method: "POST" }));
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("content-type"), "application/json");
  assert.equal(res.headers.get("access-control-allow-origin"), CORS_HEADERS["Access-Control-Allow-Origin"]);
  assert.deepEqual(await res.json(), { error: "unauthorized" });
});

Deno.test("202·405도 CORS 헤더가 붙음", async () => {
  for (const status of [202, 405]) {
    const h = withCors({ fetch: async () => Response.json({}, { status }) });
    const res = await h.fetch(new Request(URL_, { method: "POST" }));
    assert.equal(res.status, status);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    await res.body?.cancel();
  }
});
