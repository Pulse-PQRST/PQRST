// 앱에서 부르는 Edge Function 공통 인증. verify_jwt에 기대지 않고 여기서 확인
//   1) apikey: <publishable> — @supabase/server가 timing-safe로 비교
//   2) Authorization: Bearer <사용자 JWT> — verifiedClaims (claims.ts)
//      Claude 연동(OAuth) 토큰은 거절한다 (claims.ts)
import { createSupabaseContext } from "@supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appUser, bearerOf, verifiedClaims } from "./claims.ts";
import { json } from "./http.ts";

export type Authed = { ok: true; admin: SupabaseClient; userId: string } | { ok: false; response: Response };

export async function authenticateUser(req: Request): Promise<Authed> {
  const { data: ctx, error } = await createSupabaseContext(req, { auth: "publishable:*" });
  if (error) return { ok: false, response: json(error.status ?? 401, { error: "unauthorized" }) };

  const bearer = bearerOf(req);
  if (!bearer) return { ok: false, response: json(401, { error: "missing_jwt" }) };
  const claims = await verifiedClaims(ctx.supabaseAdmin, bearer);
  const user = appUser(claims);
  if (!user.ok) return { ok: false, response: json(user.status, { error: user.error }) };
  return { ok: true, admin: ctx.supabaseAdmin, userId: user.userId };
}
