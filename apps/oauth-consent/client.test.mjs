// node --test apps/oauth-consent/client.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { describeClient } from "./public/client.js";

test("Claude 주소만 Claude로 보인다", () => {
  for (const u of ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"]) {
    const r = describeClient(u, "아무 이름");
    assert.equal(r.warning, null);
    assert.match(r.title, /^Claude가/);
  }
});

test("이름이 Claude여도 다른 주소면 경고하고 그 주소를 보인다", () => {
  const fakes = [
    ["https://evil.com/cb", "evil.com"],
    ["https://claude.ai.evil.com/cb", "claude.ai.evil.com"],
    ["https://claude.ai@evil.com/cb", "evil.com"],
    ["https://evil.com/claude.ai", "evil.com"],
    ["http://claude.ai/cb", "claude.ai"],
    ["https://claude.ai:8443/cb", "claude.ai:8443"],
    ["https://localhost.evil.com/cb", "localhost.evil.com"],
    ["myapp://claude.ai/cb", "myapp://claude.ai"],
  ];
  for (const [u, target] of fakes) {
    const r = describeClient(u, "Claude");
    assert.match(r.warning ?? "", /Claude가 아니에요/, u);
    assert.equal(r.target, target);
  }
  // 비슷하게 생긴 글자(키릴 а)는 xn--로 풀려 보인다
  assert.match(describeClient("https://clаude.ai/cb", "Claude").target, /^xn--/);
});

test("이 컴퓨터로 돌아가는 연결", () => {
  for (const u of ["http://localhost:54545/callback", "http://127.0.0.1:1/cb", "http://[::1]:1/cb"]) {
    assert.match(describeClient(u, "Claude Code").title, /^이 컴퓨터의 앱/);
  }
});

test("주소가 없으면 경고", () => {
  assert.match(describeClient(undefined, undefined).warning, /알 수 없는 곳/);
});
