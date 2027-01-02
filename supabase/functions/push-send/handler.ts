// POST /push-send — 시각이 된 웹 알림을 보낸다. pg_cron이 5분마다 push_tick()으로 부른다 (보낼 것이 있을 때만)
//   인증: x-push-secret 헤더 = 비밀 값 PUSH_SEND_SECRET. 사람이나 앱이 부르는 곳이 아니다
//   한 번 집은 알림은 실패해도 다시 보내지 않는다. 두 번 울리는 것보다 한 번 빠지는 것이 낫다
import { sha256Hex } from "../_shared/crypto.ts";
import { json } from "../_shared/http.ts";
import type { Subscription } from "../_shared/webpush.ts";

export interface DuePush extends Subscription {
  subscription_id: number;
  title: string;
  body: string;
  kind: string;
  copy: string;
}

export interface PushDeps {
  /** null이면 아직 설정하지 않은 서버 */
  secret: string | null;
  claim(limit: number): Promise<DuePush[]>;
  /** 푸시 서버의 HTTP 상태 */
  send(push: DuePush): Promise<number>;
  forget(subscriptionId: number): Promise<void>;
}

const BATCH = 100;
const MAX_BATCHES = 10;

export async function handlePushSend(req: Request, deps: PushDeps): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
  if (!deps.secret) return json(503, { error: "not_configured" });
  // 해시끼리 비교한다. 걸린 시간으로 비밀 값을 알아내지 못하게
  const given = req.headers.get("x-push-secret") ?? "";
  if (await sha256Hex(given) !== await sha256Hex(deps.secret)) return json(401, { error: "unauthorized" });

  const count = { sent: 0, gone: 0, failed: 0 };
  for (let i = 0; i < MAX_BATCHES; i++) {
    const due = await deps.claim(BATCH);
    if (!due.length) break;
    await Promise.all(due.map(async (push) => {
      try {
        const status = await deps.send(push);
        if (status === 404 || status === 410) {
          count.gone++;
          await deps.forget(push.subscription_id);
        } else if (status >= 200 && status < 300) count.sent++;
        else {
          count.failed++;
          console.error(JSON.stringify({ fn: "push_send", status, host: new URL(push.endpoint).host }));
        }
      } catch (e) {
        count.failed++;
        // 오류 글에 구독 주소가 들어 있을 수 있어 이름만 남긴다
        console.error(JSON.stringify({ fn: "push_send", error: e instanceof Error ? e.name : "unknown" }));
      }
    }));
  }
  return json(200, count);
}
