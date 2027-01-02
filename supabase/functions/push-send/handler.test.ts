// 웹 알림 보내기 — deno test --config capture/deno.json push-send/
import { deepStrictEqual as assertEquals } from "node:assert";
import { type DuePush, handlePushSend, type PushDeps } from "./handler.ts";

const push = (id: number): DuePush => ({
  subscription_id: id,
  endpoint: `https://web.push.apple.com/${id}`,
  p256dh: "",
  auth: "",
  title: "t",
  body: "b",
  kind: "expression",
  copy: "review1",
});
const call = (secret?: string, method = "POST") =>
  new Request("http://x/push-send", { method, headers: secret === undefined ? {} : { "x-push-secret": secret } });

function setup(batches: DuePush[][], send: PushDeps["send"] = () => Promise.resolve(201)) {
  const forgotten: number[] = [];
  let claims = 0;
  const deps: PushDeps = {
    secret: "s3cret",
    claim: () => Promise.resolve(batches[claims++] ?? []),
    send,
    forget: (id) => Promise.resolve(void forgotten.push(id)),
  };
  return { deps, forgotten, claims: () => claims };
}

Deno.test("비밀 값이 없거나 틀리면 아무것도 집지 않는다", async () => {
  const s = setup([[push(1)]]);
  assertEquals((await handlePushSend(call(), s.deps)).status, 401);
  assertEquals((await handlePushSend(call(""), s.deps)).status, 401);
  assertEquals((await handlePushSend(call("wrong"), s.deps)).status, 401);
  assertEquals((await handlePushSend(call("s3cret", "GET"), s.deps)).status, 405);
  assertEquals((await handlePushSend(call(""), { ...s.deps, secret: null })).status, 503);
  assertEquals(s.claims(), 0);
});

Deno.test("남은 것이 없을 때까지 집어 보내고, 사라진 구독만 지운다", async () => {
  const s = setup([[push(1), push(2), push(3)], [push(4), push(5)]], (p) => {
    if (p.subscription_id === 5) return Promise.reject(new TypeError("network https://web.push.apple.com/secret"));
    return Promise.resolve({ 1: 201, 2: 410, 3: 404, 4: 403 }[p.subscription_id]!);
  });
  const res = await handlePushSend(call("s3cret"), s.deps);
  assertEquals(await res.json(), { sent: 1, gone: 2, failed: 2 });
  assertEquals(s.forgotten.sort(), [2, 3]);
  assertEquals(s.claims(), 3);
});
