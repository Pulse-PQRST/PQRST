// 앱이 로그인한 사용자로 부르는 POST 함수의 공통 틀: CORS → 405 → 인증 → 본문 → 오류를 JSON으로
import type { SupabaseClient } from "@supabase/supabase-js";
import { authenticateUser } from "./auth.ts";
import { withCors } from "./cors.ts";
import { json, withErrors } from "./http.ts";

/** name: 로그의 fn 값 */
export function userEndpoint(
  name: string,
  handle: (req: Request, auth: { admin: SupabaseClient; userId: string }) => Promise<Response>,
) {
  return withCors({
    async fetch(req: Request): Promise<Response> {
      if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
      const auth = await authenticateUser(req);
      if (!auth.ok) return auth.response;
      return withErrors(name, () => handle(req, auth));
    },
  });
}
