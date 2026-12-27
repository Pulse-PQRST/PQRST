// 사용법은 handler.ts 맨 위 주석. verify_jwt = false (config.jsonc) — 인증은 여기서 한다.
import { createSupabaseContext } from "@supabase/server";
import { type Auth, handleCapture } from "./handler.ts";
import { createDeps } from "./deps.ts";
import { appUser, bearerOf, verifiedClaims } from "../_shared/claims.ts";
import { withCors } from "../_shared/cors.ts";

export default withCors({
  async fetch(req: Request): Promise<Response> {
    // 1) 모든 호출: apikey 헤더에 우리 publishable 키 (@supabase/server가 timing-safe로 비교)
    const { data: ctx, error } = await createSupabaseContext(req, { auth: "publishable:*" });
    if (error) return Response.json({ error: "unauthorized" }, { status: error.status ?? 401 });

    // 2) 앱 안 호출은 Authorization: Bearer <사용자 JWT>도 보낸다.
    const bearer = bearerOf(req);
    let auth: Auth = { mode: "publishable" };
    if (bearer) {
      const claims = await verifiedClaims(ctx.supabaseAdmin, bearer);
      const user = appUser(claims);
      if (!user.ok) return Response.json({ error: user.error }, { status: user.status });
      auth = { mode: "user", userId: user.userId };
    }

    return handleCapture(req, auth, createDeps(ctx.supabaseAdmin));
  },
});
