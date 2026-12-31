// node --test apps/site/*.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { requestInvite, sendInquiry } from "./public/send.js";

const config = { supabaseUrl: "https://x.supabase.co", publishableKey: "sb_publishable_x" };
const reply = (status, body) => async () => new Response(body === undefined ? null : JSON.stringify(body), { status });
const never = () => assert.fail("요청을 보내면 안 된다");
const spy = (sent) => async (url, init) => {
  Object.assign(sent, { url, headers: init.headers, body: JSON.parse(init.body) });
  return new Response(null, { status: 204 });
};

test("초대: 이메일과 동의를 먼저 확인하고, 틀리면 보내지 않는다", async () => {
  for (const email of ["", "abc", "a@b", "a b@example.com", "a@example.com,b@example.com"]) {
    assert.equal(await requestInvite(config, { email, consent: true }, never), "invalid_email", email);
  }
  assert.equal(await requestInvite(config, { email: "a@example.com", consent: false }, never), "consent_required");
});

test("초대: 앞뒤 빈칸을 떼고 본문에만 담아 보낸다", async () => {
  const sent = {};
  assert.equal(await requestInvite(config, { email: " a@example.com ", consent: true }, spy(sent)), null);
  assert.equal(sent.url, "https://x.supabase.co/rest/v1/rpc/request_invite");
  assert.equal(sent.headers.apikey, config.publishableKey);
  assert.deepEqual(sent.body, { p_email: "a@example.com", p_consent: true });
});

test("문의: 내용, 이메일, 동의를 위에서부터 확인한다", async () => {
  assert.equal(await sendInquiry(config, { body: " \n", email: "", consent: false }, never), "body_required");
  assert.equal(await sendInquiry(config, { body: "안녕", email: "abc", consent: false }, never), "invalid_email");
  assert.equal(await sendInquiry(config, { body: "안녕", email: "a@example.com", consent: false }, never), "consent_required");
});

test("문의: 줄바꿈을 지키고 본문에만 담아 보낸다", async () => {
  const sent = {};
  assert.equal(await sendInquiry(config, { body: " 첫 줄\n둘째 줄 ", email: "a@example.com", consent: true }, spy(sent)), null);
  assert.equal(sent.url, "https://x.supabase.co/rest/v1/rpc/send_inquiry");
  assert.deepEqual(sent.body, { p_email: "a@example.com", p_body: "첫 줄\n둘째 줄", p_consent: true });
});

test("서버 오류를 화면 문구로 바꾼다", async () => {
  const ok = { email: "a@example.com", consent: true };
  assert.equal(await requestInvite(config, ok, reply(400, { message: "daily_limit" })), "daily_limit");
  assert.equal(await requestInvite(config, ok, reply(500, { message: "toString" })), "failed");
  assert.equal(await requestInvite(config, ok, reply(502)), "failed");
  assert.equal(await requestInvite(config, ok, async () => { throw new TypeError("offline"); }), "failed");
});
