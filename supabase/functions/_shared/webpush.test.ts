// 웹푸시 암호화와 증명 — deno test --config capture/deno.json _shared/
import { deepStrictEqual as assertEquals, ok } from "node:assert";
import { encrypt, fromB64url, isPushHost, toB64url, vapidHeader } from "./webpush.ts";

const P256 = { kty: "EC", crv: "P-256" };
const jwk = (pub: string, d?: string) => {
  const b = fromB64url(pub);
  return { ...P256, x: toB64url(b.slice(1, 33)), y: toB64url(b.slice(33)), ...(d ? { d } : {}) };
};

Deno.test("encrypt: RFC 8291 부록 A의 예와 한 글자도 다르지 않다", async () => {
  const pub = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
  const ecdh = { name: "ECDH", namedCurve: "P-256" };
  const keys = {
    publicKey: await crypto.subtle.importKey("jwk", jwk(pub), ecdh, true, []),
    privateKey: await crypto.subtle.importKey(
      "jwk",
      jwk(pub, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"),
      ecdh,
      true,
      [
        "deriveBits",
      ],
    ),
  };
  const sub = {
    p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    auth: "BTBZMqHH6r4Tts7J_aSIgg",
  };
  const out = await encrypt(
    sub,
    "When I grow up, I want to be a watermelon",
    fromB64url("DGv6ra1nlYgDCS1FRnbzlw"),
    keys,
  );
  assertEquals(
    toB64url(out),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
});

Deno.test("vapidHeader: 푸시 서버 주소와 기한이 들어 있고 공개 키로 서명이 맞다", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const { x, y, d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const key = { ...P256, x: x!, y: y!, d: d! };
  const header = await vapidHeader("https://web.push.apple.com/abc?d=1", key, "https://a.app", 1_000_000);
  const [, head, claims, sig, k] = header.match(/^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/)!;
  const text = (s: string) => JSON.parse(new TextDecoder().decode(fromB64url(s)));
  assertEquals(text(head), { typ: "JWT", alg: "ES256" });
  assertEquals(text(claims), { aud: "https://web.push.apple.com", exp: 1000 + 43200, sub: "https://a.app" });
  assertEquals(k, toB64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))));
  const signed = new TextEncoder().encode(`${head}.${claims}`);
  ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, fromB64url(sig), signed));
});

Deno.test("isPushHost: Apple과 Google의 푸시 서버만", () => {
  ok(isPushHost("https://web.push.apple.com/QAB"));
  ok(isPushHost("https://fcm.googleapis.com/fcm/send/x"));
  for (
    const bad of [
      "http://web.push.apple.com/x",
      "https://push.apple.com.example.com/x",
      "https://web.push.apple.com@example.com/x",
      "https://web.push.apple.com:8443/x",
      "https://127.0.0.1/x",
      "x",
    ]
  ) ok(!isPushHost(bad), bad);
});
