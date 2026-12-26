// 사용법은 handler.ts 맨 위 주석. verify_jwt = false (config.jsonc) — 인증은 여기서 한다.
import { createSupabaseContext } from "@supabase/server";
import { type Auth, handleCapture } from "./handler.ts";
import { createDeps } from "./deps.ts";
import { appUser } from "../_shared/claims.ts";
import { withCors } from "../_shared/cors.ts";

export default withCors({
  async fetch(req: Request): Promise<Response> {
    // 1) 모든 호출: apikey 헤더에 우리 publishable 키 (@supabase/server가 timing-safe로 비교)
    const { data: ctx, error } = await createSupabaseContext(req, { auth: "publishable:*" });
    if (error) return Response.json({ error: "unauthorized" }, { status: error.status ?? 401 });

    // 2) 앱 안 호출은 Authorization: Bearer <사용자 JWT>도 보낸다.
    //    @supabase/server의 'user' 모드는 비대칭 서명 키(kid)만 받아서 로컬 CLI의 HS256 토큰을 거절하므로,
    //    두 방식을 다 확인하는 supabase-js getClaims를 쓴다 (비대칭이면 JWKS로 로컬 검증, 아니면 Auth 서버 확인).
    const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    let auth: Auth = { mode: "publishable" };
    if (bearer) {
      // 형식이 깨진 토큰이면 getClaims가 error를 돌려주지 않고 throw한다 → 401로 처리
      const claims = await ctx.supabaseAdmin.auth.getClaims(bearer)
        .then(({ data, error }) => (error ? null : data?.claims))
        .catch(() => null);
      const user = appUser(claims);
      if (!user.ok) return Response.json({ error: user.error }, { status: user.status });
      auth = { mode: "user", userId: user.userId };
    }

    return handleCapture(req, auth, createDeps(ctx.supabaseAdmin));
  },
});
