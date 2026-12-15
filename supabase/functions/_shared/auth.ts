// 앱에서 부르는 Edge Function 공통 인증 (capture/index.ts와 같은 방식). verify_jwt에 기대지 않고 여기서 확인
//   1) apikey: <publishable> — @supabase/server가 timing-safe로 비교
//   2) Authorization: Bearer <사용자 JWT> — supabase-js getClaims (로컬 HS256·클라우드 비대칭 둘 다)
import { createSupabaseContext } from "@supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Authed = { ok: true; admin: SupabaseClient; userId: string } | { ok: false; response: Response };

export async function authenticateUser(req: Request): Promise<Authed> {
  const { data: ctx, error } = await createSupabaseContext(req, { auth: "publishable:*" });
  if (error) return { ok: false, response: Response.json({ error: "unauthorized" }, { status: error.status ?? 401 }) };

  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!bearer) return { ok: false, response: Response.json({ error: "missing_jwt" }, { status: 401 }) };
  const claims = await ctx.supabaseAdmin.auth.getClaims(bearer)
    .then(({ data, error }) => (error ? null : data?.claims))
    .catch(() => null);
  if (!claims?.sub || claims.role !== "authenticated") {
    return { ok: false, response: Response.json({ error: "invalid_jwt" }, { status: 401 }) };
  }
  return { ok: true, admin: ctx.supabaseAdmin, userId: claims.sub };
}

export { background } from "./background.ts";

export const json = (status: number, body: unknown) => Response.json(body, { status });
