// node --test apps/site/*.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { requestInvite } from "./public/invite.js";

const config = { supabaseUrl: "https://x.supabase.co", publishableKey: "sb_publishable_x" };
const reply = (status, body) => async () => new Response(body === undefined ? null : JSON.stringify(body), { status });
const never = () => assert.fail("요청을 보내면 안 된다");

test("이메일과 동의를 먼저 확인하고, 틀리면 보내지 않는다", async () => {
  for (const bad of ["", "abc", "a@b", "a b@example.com", "a@example.com,b@example.com"]) {
    assert.equal(await requestInvite(config, bad, true, never), "invalid_email", bad);
  }
  assert.equal(await requestInvite(config, "a@example.com", false, never), "consent_required");
});

test("앞뒤 빈칸을 떼고 본문에만 담아 보낸다", async () => {
  let sent;
  const r = await requestInvite(config, " a@example.com ", true, async (url, init) => {
    sent = { url, init };
    return new Response(null, { status: 204 });
  });
  assert.equal(r, null);
  assert.equal(sent.url, "https://x.supabase.co/rest/v1/rpc/request_invite");
  assert.equal(sent.init.headers.apikey, config.publishableKey);
  assert.deepEqual(JSON.parse(sent.init.body), { p_email: "a@example.com", p_consent: true });
});

test("서버 오류를 화면 문구로 바꾼다", async () => {
  assert.equal(await requestInvite(config, "a@example.com", true, reply(400, { message: "daily_limit" })), "daily_limit");
  assert.equal(await requestInvite(config, "a@example.com", true, reply(500, { message: "toString" })), "failed");
  assert.equal(await requestInvite(config, "a@example.com", true, reply(502)), "failed");
  assert.equal(await requestInvite(config, "a@example.com", true, async () => { throw new TypeError("offline"); }), "failed");
});
