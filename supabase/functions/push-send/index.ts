// 사용법은 handler.ts 맨 위 주석. verify_jwt = false (config.jsonc) — 인증은 handler가 비밀 값으로 한다
//   비밀 값: PUSH_SEND_SECRET, VAPID_KEY(JWK 한 줄). 만드는 법은 docs/web-temp-plan.md
import { createAdminClient } from "@supabase/server/core";
import { drain } from "../_shared/cors.ts";
import { must } from "../_shared/db.ts";
import { withErrors } from "../_shared/http.ts";
import { encrypt, isPushHost, vapidHeader, type VapidKey } from "../_shared/webpush.ts";
import { handlePushSend } from "./handler.ts";

/** 푸시 서버가 문제를 알릴 곳 */
const SUBJECT = "https://pullin-app.vercel.app";
/** 기기가 꺼져 있으면 푸시 서버가 들고 있는 시간(초). 늦은 복습 알림은 필요 없다 */
const TTL = 1800;
const TIMEOUT_MS = 10_000;

export default {
  async fetch(req: Request): Promise<Response> {
    const res = await withErrors("push_send", () => {
      const key = Deno.env.get("VAPID_KEY");
      const admin = createAdminClient();
      return handlePushSend(req, {
        secret: key ? Deno.env.get("PUSH_SEND_SECRET") || null : null,
        async claim(limit) {
          return must(await admin.rpc("claim_push", { p_limit: limit })) ?? [];
        },
        async send({ endpoint, p256dh, auth, title, body, kind, copy }) {
          if (!isPushHost(endpoint)) return 410;
          const r = await fetch(endpoint, {
            method: "POST",
            redirect: "manual",
            signal: AbortSignal.timeout(TIMEOUT_MS),
            headers: {
              authorization: await vapidHeader(endpoint, JSON.parse(key!) as VapidKey, SUBJECT),
              "content-encoding": "aes128gcm",
              "content-type": "application/octet-stream",
              ttl: String(TTL),
              urgency: "normal",
            },
            body: await encrypt({ p256dh, auth }, JSON.stringify({ title, body, kind, copy })),
          });
          await r.body?.cancel();
          return r.status;
        },
        async forget(id) {
          must(await admin.from("push_subscriptions").delete().eq("id", id));
        },
      });
    });
    await drain(req);
    return res;
  },
};
