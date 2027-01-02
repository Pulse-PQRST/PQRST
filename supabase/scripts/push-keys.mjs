// 웹 알림의 비밀 값을 만든다. 쓰는 법은 docs/web-temp-plan.md의 'Supabase 프로젝트를 가진 팀원이 할 일'
//   node supabase/scripts/push-keys.mjs
//   나온 값은 레포, PR, 메신저에 남기지 않는다. 다시 만들면 이미 받던 사람은 알림을 다시 켜야 한다
import { randomBytes, webcrypto } from 'node:crypto';

const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const { kty, crv, x, y, d } = await webcrypto.subtle.exportKey('jwk', pair.privateKey);
const publicKey = Buffer.from(await webcrypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');

console.log(`비밀 (Supabase에만)
  VAPID_KEY=${JSON.stringify({ kty, crv, x, y, d })}
  PUSH_SEND_SECRET=${randomBytes(32).toString('base64url')}

공개 (Vercel 환경 변수)
  EXPO_PUBLIC_VAPID_KEY=${publicKey}`);
