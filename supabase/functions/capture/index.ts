// 사용법은 handler.ts 맨 위 주석 참고. verify_jwt = false (config.jsonc) — 인증은 여기서 한다.
import { createSupabaseContext } from "@supabase/server";
import { type Auth, handleCapture } from "./handler.ts";
import { createDeps } from "./deps.ts";

export default {
  async fetch(req: Request): Promise<Response> {
    // 'user': Authorization의 사용자 JWT (앱 안) / 'publishable:*': apikey 헤더의 publishable 키 (공유 시트)
    // JWT가 있는데 틀리면 publishable로 내려가지 않고 바로 거절된다 (@supabase/server 동작).
    const { data: ctx, error } = await createSupabaseContext(req, { auth: ["user", "publishable:*"] });
    if (error) return Response.json({ error: "unauthorized" }, { status: error.status ?? 401 });

    const auth: Auth = ctx.authMode === "user" && ctx.userClaims
      ? { mode: "user", userId: ctx.userClaims.id }
      : { mode: "publishable" };

    return handleCapture(req, auth, createDeps(ctx.supabaseAdmin));
  },
};
