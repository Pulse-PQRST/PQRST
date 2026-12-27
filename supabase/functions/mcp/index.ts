// 원격 MCP 서버 (Streamable HTTP, 요청마다 새 서버 — Edge Function은 상태가 없다). 설계는 docs/mcp.md
//   URL: https://<ref>.supabase.co/functions/v1/mcp  — claude.ai 커스텀 커넥터·Claude Code에 이 주소를 넣는다
//   인증: Supabase Auth OAuth 2.1 서버가 발급한 사용자 토큰 (Authorization: Bearer)
//     - 토큰이 없거나 틀리면 401 + WWW-Authenticate: Bearer resource_metadata=".../mcp/oauth-protected-resource"
//       (withOAuthProtectedResource가 메타데이터 응답과 헤더를 맡는다 → Claude가 로그인 서버를 찾아감)
//     - verify_jwt = false (config.jsonc): 로그인 전 메타데이터 요청도 받아야 해서. 호출자는 여기서 확인한다
//     - 토큰 확인은 다른 함수처럼 getClaims (@supabase/server 'user' 모드는 로컬 CLI의 HS256 토큰을 거절해서)
//     - 앱(설정 → 연결된 앱)에서 끊었으면 만료 전 토큰도 401. 세션이 남아 있는지 요청마다 본다
//     - 익명 계정은 받지 않는다 (이메일을 연결한 계정만 — 동의 페이지에서 이메일·비밀번호로 로그인)
import { createMcpHandler } from "@modelcontextprotocol/server";
import { withOAuthProtectedResource } from "@supabase/server";
import { createAdminClient, createContextClient } from "@supabase/server/core";
import { bearerOf, oauthSession, verifiedClaims } from "../_shared/claims.ts";
import { drain } from "../_shared/cors.ts";
import { buildServer } from "./server.ts";
import { createToolDeps } from "./deps.ts";

const unauthorized = (error: string) => Response.json({ error }, { status: 401 });

const handle = withOAuthProtectedResource(async (req: Request): Promise<Response> => {
  const token = bearerOf(req);
  if (!token) return unauthorized("missing_token");

  const admin = createAdminClient();
  const claims = await verifiedClaims(admin, token);
  if (!claims?.sub || claims.role !== "authenticated") return unauthorized("invalid_token");
  if (claims.is_anonymous === true) {
    return Response.json({ error: "anonymous_not_supported" }, { status: 403 });
  }

  const session = oauthSession(claims);
  if (session) {
    const { data: active, error } = await admin.rpc("oauth_session_active", session);
    if (error) {
      console.error(JSON.stringify({ fn: "mcp", error: error.message }));
      return Response.json({ error: "internal" }, { status: 503 });
    }
    if (!active) return unauthorized("disconnected");
  }

  const asUser = createContextClient({ auth: { token } });
  const deps = createToolDeps(admin, asUser);
  return createMcpHandler(() => buildServer(deps, claims.sub)).fetch(req);
});

export default {
  async fetch(req: Request): Promise<Response> {
    const res = await handle(req);
    await drain(req); // 토큰이 없어 바로 거절한 요청
    return res;
  },
};
