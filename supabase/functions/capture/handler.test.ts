// deno test supabase/functions/capture/
import { deepStrictEqual as assertEquals } from "node:assert";
import { type Auth, type CaptureDeps, type CaptureRow, DailyLimitError, handleCapture } from "./handler.ts";
import { sha256Hex } from "../_shared/crypto.ts";

const USER = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "bbbbbbbb-0000-4000-8000-000000000002";
const TOKEN = "pqc_testtoken";

function fakeDeps(opts: { lang?: string | null | undefined; tokenRevoked?: boolean } = {}) {
  const state = {
    captures: new Map<string, CaptureRow & { status: string }>(),
    uploads: new Map<string, number>(),
    removed: [] as string[],
    events: [] as { userId: string; name: string; props: Record<string, unknown> }[],
    touched: [] as string[],
    analyzed: [] as string[],
    failInsert: false,
    limit: "" as "" | "before" | "race",
  };
  let n = 0;
  const lang = "lang" in opts ? opts.lang : "es";
  const deps: CaptureDeps = {
    async findActiveToken(hash) {
      return !opts.tokenRevoked && hash === await sha256Hex(TOKEN) ? { id: "tok-1", user_id: USER } : null;
    },
    getTargetLang: async () => lang,
    findCapture: async (id) => state.captures.get(id) ?? null,
    limitReached: async () => state.limit === "before",
    uploadImage: async (path, bytes) => void state.uploads.set(path, bytes.byteLength),
    removeImage: async (path) => void state.removed.push(path),
    insertCapture: async (row) => {
      if (state.failInsert) throw new Error("db down");
      if (state.limit === "race") throw new DailyLimitError();
      state.captures.set(row.id, { ...row, status: "analyzing" });
    },
    logEvent: async (userId, name, props) => void state.events.push({ userId, name, props }),
    touchToken: async (id) => void state.touched.push(id),
    startAnalysis: async (id) => void state.analyzed.push(id),
    background: () => {},
    newId: () => `00000000-0000-4000-8000-00000000000${++n}`,
  };
  // background 작업은 즉시 실행된 것으로 본다 (위 함수들이 동기적으로 state를 바꿈)
  return { deps, state };
}

const user: Auth = { mode: "user", userId: USER };
const share: Auth = { mode: "publishable" };

function jsonReq(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://x/capture", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}
function imageReq(fields: Record<string, string>, file?: File, headers: Record<string, string> = {}) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (file) form.set("image", file);
  return new Request("http://x/capture", { method: "POST", headers, body: form });
}
async function call(req: Request, auth: Auth, deps: CaptureDeps) {
  const res = await handleCapture(req, auth, deps);
  return { status: res.status, body: await res.json() };
}
const tokenHeader = { "x-capture-token": TOKEN };

Deno.test("share_text with valid token → 202, row, analysis, event, token touched", async () => {
  const { deps, state } = fakeDeps();
  const r = await call(
    jsonReq({ source: "share_text", text: "  ¿Me pasas la papa?  ", source_app: "Safari" }, tokenHeader),
    share,
    deps,
  );
  assertEquals(r.status, 202);
  assertEquals(r.body.status, "analyzing");
  const row = state.captures.get(r.body.capture_id)!;
  assertEquals([row.user_id, row.lang, row.source, row.raw_text, row.source_app], [
    USER,
    "es",
    "share_text",
    "¿Me pasas la papa?",
    "Safari",
  ]);
  assertEquals(state.analyzed, [r.body.capture_id]);
  assertEquals(state.touched, ["tok-1"]);
  assertEquals(state.events.map((e) => [e.name, e.props.chars]), [["share_sent", 18]]);
});

Deno.test("in_app_text with user JWT → 202, no share_sent event, no token touch", async () => {
  const { deps, state } = fakeDeps();
  const r = await call(jsonReq({ source: "in_app_text", text: "take off" }), user, deps);
  assertEquals(r.status, 202);
  assertEquals(state.events.length, 0);
  assertEquals(state.touched.length, 0);
});

Deno.test("auth failures", async () => {
  const { deps } = fakeDeps();
  assertEquals(
    (await call(jsonReq({ source: "share_text", text: "a" }), share, deps)).body.error,
    "missing_capture_token",
  );
  assertEquals(
    (await call(jsonReq({ source: "share_text", text: "a" }, { "x-capture-token": "pqc_wrong" }), share, deps)).body
      .error,
    "invalid_capture_token",
  );
  const revoked = fakeDeps({ tokenRevoked: true }).deps;
  assertEquals((await call(jsonReq({ source: "share_text", text: "a" }, tokenHeader), share, revoked)).status, 401);
});

Deno.test("source must match caller type", async () => {
  const { deps } = fakeDeps();
  assertEquals((await call(jsonReq({ source: "in_app_text", text: "a" }, tokenHeader), share, deps)).status, 403);
  // Android 공유 받기는 앱 세션(JWT)으로 share_text를 보낸다
  assertEquals((await call(jsonReq({ source: "share_text", text: "a" }), user, deps)).status, 202);
  assertEquals((await call(jsonReq({ source: "ask", text: "a" }), user, deps)).body.error, "invalid_source");
});

Deno.test("text validation: empty, 300 code points ok, 301 rejected", async () => {
  const { deps } = fakeDeps();
  assertEquals((await call(jsonReq({ source: "in_app_text", text: "   " }), user, deps)).body.error, "empty_text");
  // 이모지 300개 = JS length 600이지만 Postgres char_length 300 → 통과해야 함
  assertEquals((await call(jsonReq({ source: "in_app_text", text: "😀".repeat(300) }), user, deps)).status, 202);
  assertEquals(
    (await call(jsonReq({ source: "in_app_text", text: "a".repeat(301) }), user, deps)).body.error,
    "text_too_long",
  );
});

Deno.test("profile: onboarding required / missing", async () => {
  assertEquals(
    (await call(jsonReq({ source: "in_app_text", text: "a" }), user, fakeDeps({ lang: null }).deps)).body.error,
    "onboarding_required",
  );
  assertEquals(
    (await call(jsonReq({ source: "in_app_text", text: "a" }), user, fakeDeps({ lang: undefined }).deps)).status,
    404,
  );
});

Deno.test("share_image → uploaded to {user}/{id}.jpg and image_path saved", async () => {
  const { deps, state } = fakeDeps();
  const file = new File([new Uint8Array(1234)], "s.jpg", { type: "image/jpeg" });
  const r = await call(imageReq({ source: "share_image" }, file, tokenHeader), share, deps);
  assertEquals(r.status, 202);
  const path = `${USER}/${r.body.capture_id}.jpg`;
  assertEquals(state.uploads.get(path), 1234);
  assertEquals(state.captures.get(r.body.capture_id)!.image_path, path);
  assertEquals(state.events[0].props.image_bytes, 1234);
});

Deno.test("image validation", async () => {
  const { deps } = fakeDeps();
  assertEquals((await call(imageReq({ source: "in_app_image" }), user, deps)).body.error, "missing_image");
  const gif = new File([new Uint8Array(10)], "a.gif", { type: "image/gif" });
  assertEquals((await call(imageReq({ source: "in_app_image" }, gif), user, deps)).status, 415);
  const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "b.png", { type: "image/png" });
  assertEquals((await call(imageReq({ source: "in_app_image" }, big), user, deps)).status, 413);
});

Deno.test("insert failure removes the uploaded image and returns 500", async () => {
  const { deps, state } = fakeDeps();
  state.failInsert = true;
  const file = new File([new Uint8Array(5)], "s.png", { type: "image/png" });
  const r = await call(imageReq({ source: "in_app_image" }, file), user, deps);
  assertEquals(r.status, 500);
  assertEquals(state.removed.length, 1);
});

Deno.test("client_capture_id makes retries idempotent", async () => {
  const { deps, state } = fakeDeps();
  const cid = "C0FFEE00-0000-4000-8000-000000000099";
  const first = await call(
    jsonReq({ source: "share_text", text: "hola", client_capture_id: cid }, tokenHeader),
    share,
    deps,
  );
  const again = await call(
    jsonReq({ source: "share_text", text: "hola", client_capture_id: cid }, tokenHeader),
    share,
    deps,
  );
  assertEquals([first.status, again.status], [202, 202]);
  assertEquals(first.body.capture_id, cid.toLowerCase());
  assertEquals(again.body.duplicate_request, true);
  assertEquals(state.captures.size, 1);
  assertEquals(state.analyzed.length, 1);
  // 다른 사용자가 같은 id를 쓰면 거절
  state.captures.get(cid.toLowerCase())!.user_id = OTHER;
  assertEquals(
    (await call(jsonReq({ source: "share_text", text: "hola", client_capture_id: cid }, tokenHeader), share, deps))
      .status,
    409,
  );
  assertEquals(
    (await call(jsonReq({ source: "in_app_text", text: "a", client_capture_id: "nope" }), user, deps)).status,
    400,
  );
});

Deno.test("method and content-type", async () => {
  const { deps } = fakeDeps();
  assertEquals((await call(new Request("http://x/capture"), user, deps)).status, 405);
  const txt = new Request("http://x/capture", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: "hi",
  });
  assertEquals((await call(txt, user, deps)).status, 415);
});

Deno.test("sha256Hex matches Postgres encode(sha256(...),'hex')", async () => {
  // select encode(sha256(convert_to('pqc_testtoken','UTF8')),'hex')
  assertEquals(await sha256Hex(TOKEN), PG_HASH);
});
const PG_HASH = "3264086d8e0c6d58fdb3eb51d882c53d229f4a844a1fd80c2af40bbc029028c2";

Deno.test("a resend that loses the race keeps the first photo", async () => {
  const { deps, state } = fakeDeps();
  const cid = "c0ffee00-0000-4000-8000-000000000077";
  // 처음 확인할 때는 없었는데, 넣으려는 사이 먼저 보낸 요청이 행을 만들었다
  deps.insertCapture = async (row) => {
    state.captures.set(row.id, { ...row, status: "analyzing" });
    throw new Error("duplicate key");
  };
  const file = new File([new Uint8Array(5)], "s.png", { type: "image/png" });
  const r = await call(imageReq({ source: "in_app_image", client_capture_id: cid }, file), user, deps);
  assertEquals(r.status, 202);
  assertEquals(state.removed, []);
});

Deno.test("daily limit → 429, no photo left behind; a repeated request still gets its row", async () => {
  const { deps, state } = fakeDeps();
  const photo = () => imageReq({ source: "in_app_image" }, new File(["x"], "a.png", { type: "image/png" }));
  const id = "cccccccc-0000-4000-8000-000000000003";
  const text = () => jsonReq({ source: "in_app_text", text: "hola", client_capture_id: id });
  assertEquals((await call(text(), user, deps)).status, 202);

  state.limit = "before";
  assertEquals(await call(photo(), user, deps), { status: 429, body: { error: "daily_limit" } });
  assertEquals(state.uploads.size, 0);
  assertEquals((await call(text(), user, deps)).status, 202, "already sent");

  state.limit = "race";
  assertEquals((await call(photo(), user, deps)).status, 429);
  assertEquals(state.removed.length, 1);
});
