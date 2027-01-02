// 웹푸시 한 건 보내기: 본문 암호화(RFC 8291, aes128gcm)와 보내는 쪽 증명(VAPID, RFC 8292). WebCrypto만 쓴다
//   본문은 브라우저가 준 키로 잠가서 중간의 Apple과 Google은 읽지 못한다

type Bytes = Uint8Array<ArrayBuffer>;

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** VAPID 비밀 키 (P-256 JWK). supabase/scripts/push-keys.mjs가 만든다 */
export type VapidKey = { kty: string; crv: string; x: string; y: string; d: string };

const enc = new TextEncoder();

export const toB64url = (b: Uint8Array): string =>
  btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

export const fromB64url = (s: string): Bytes =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

const ECDH = { name: "ECDH", namedCurve: "P-256" };

/** 알림 한 건을 잠근다. salt와 keys는 테스트에서만 정한다 (보낼 때마다 새로 만들어야 한다) */
export async function encrypt(
  sub: Pick<Subscription, "p256dh" | "auth">,
  text: string,
  salt: Bytes = crypto.getRandomValues(new Uint8Array(16)),
  keys?: CryptoKeyPair,
): Promise<Bytes> {
  const pair = keys ?? await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]) as CryptoKeyPair;
  const theirs = fromB64url(sub.p256dh);
  const ours = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: await crypto.subtle.importKey("raw", theirs, ECDH, false, []) },
      pair.privateKey,
      256,
    ),
  );
  const ikm = await hkdf(fromB64url(sub.auth), shared, concat(enc.encode("WebPush: info\0"), theirs, ours), 32);
  const key = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const iv = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  // 끝의 2 = 마지막 레코드라는 표시
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aes,
    concat(enc.encode(text), new Uint8Array([2])),
  );
  // 머리: salt(16) · 레코드 크기 4096(4) · 키 길이 65(1) · 우리 공개 키(65)
  return concat(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(sealed));
}

/** Authorization 헤더. 푸시 서버 주소마다 따로, 12시간 동안 쓸 수 있다 */
export async function vapidHeader(endpoint: string, key: VapidKey, subject: string, now = Date.now()): Promise<string> {
  const part = (o: unknown) => toB64url(enc.encode(JSON.stringify(o)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject };
  const body = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
  const { kty, crv, x, y, d } = key;
  const signer = await crypto.subtle.importKey(
    "jwk",
    { kty, crv, x, y, d },
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    [
      "sign",
    ],
  );
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signer, enc.encode(body));
  const publicKey = toB64url(concat(new Uint8Array([4]), fromB64url(x), fromB64url(y)));
  return `vapid t=${body}.${toB64url(new Uint8Array(sig))}, k=${publicKey}`;
}

/** 구독 주소는 사용자가 보낸 값이다. DB(push_subscriptions)와 같은 곳만 */
export const isPushHost = (endpoint: string): boolean => {
  if (!URL.canParse(endpoint)) return false;
  const u = new URL(endpoint);
  return u.protocol === "https:" && !u.port && !u.username &&
    (u.hostname === "fcm.googleapis.com" || u.hostname.endsWith(".push.apple.com"));
};
