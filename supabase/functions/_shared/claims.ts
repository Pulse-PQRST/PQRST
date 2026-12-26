// 사용자 토큰의 claims 확인. 앱에서 부르는 함수(auth.ts, capture)가 같이 쓴다
//   Claude 연동(OAuth)으로 받은 토큰도 role이 authenticated인 일반 사용자 토큰이고, client_id만 더 있다.
//   그 토큰은 mcp 함수에서만 받는다. DB와 Storage는 마이그레이션 20261227120000이 막는다
export type AppUser = { ok: true; userId: string } | { ok: false; status: 401 | 403; error: string };

export function appUser(
  claims: { sub?: string; role?: string; client_id?: unknown } | null | undefined,
): AppUser {
  if (!claims?.sub || claims.role !== "authenticated") return { ok: false, status: 401, error: "invalid_jwt" };
  if (claims.client_id) return { ok: false, status: 403, error: "oauth_token_not_allowed" };
  return { ok: true, userId: claims.sub };
}
