# MCP 서버 (Claude 연결)

Claude(claude.ai, 데스크톱, 모바일, Claude Code)에서 Pullin’을 쓸 수 있게 하는 원격 MCP 서버다. 두 가지를 한다.

1. 대화에서 나온 표현을 저장한다. Claude가 직접 정리해서 보내고, 서버는 LLM으로 다시 분석하지 않는다.
2. 오늘 복습할 카드를 Claude에게 준다. Claude는 대화로 퀴즈를 낸다. 채점과 FSRS 기록은 하지 않는다.

## 구성

| 부분 | 위치 | 하는 일 |
| --- | --- | --- |
| MCP 서버 | `supabase/functions/mcp` | Streamable HTTP. 요청마다 새 서버를 만든다(Edge Function은 상태가 없다). URL은 `https://<ref>.supabase.co/functions/v1/mcp` |
| 로그인 서버 | Supabase Auth OAuth 2.1 서버(베타) | Authorization Code + PKCE, 동적 클라이언트 등록(DCR), 토큰 발급과 갱신 |
| 동의 페이지 | `apps/oauth-consent` | 정적 페이지. 이메일·비밀번호로 로그인한 뒤 허용이나 거절을 누른다. 요청한 쪽이 적은 이름은 믿지 않고 받는 주소로 Claude인지 판단한다(`public/client.js`). 로그인은 남기지 않는다. Vercel 등에 따로 배포한다. |
| 복습 조회 | `review_due(lang, limit)` RPC | `docs/schema.md` §4 |

## 인증 흐름

1. 사용자가 claude.ai 설정 → 커넥터 → 커스텀 커넥터 추가에 MCP URL을 넣는다.
2. Claude가 토큰 없이 부른다 → 401과 `WWW-Authenticate: Bearer resource_metadata=".../functions/v1/mcp/oauth-protected-resource"`
3. Claude가 그 메타데이터(RFC 9728)에서 로그인 서버 `https://<ref>.supabase.co/auth/v1`를 찾고, `/.well-known/oauth-authorization-server/auth/v1`을 읽는다.
4. Claude가 DCR로 자신을 등록한다. 리다이렉트는 `https://claude.ai/api/mcp/auth_callback`이고, Claude Code는 localhost다.
5. Supabase가 브라우저를 `Site URL + /oauth/consent?authorization_id=…`로 보낸다 → 동의 페이지에서 로그인하고 허용한다 → Claude가 토큰을 받는다.
6. 이후 요청은 `Authorization: Bearer <사용자 access token>`으로 온다. 토큰은 일반 Supabase JWT에 `client_id`를 더한 것이고, MCP 도구에만 쓸 수 있다(아래 '토큰으로 할 수 있는 일'). Claude는 만료 전에 refresh token으로 갱신한다.

- 메타데이터 응답과 401 헤더는 `@supabase/server`의 `withOAuthProtectedResource`가 맡는다.
- 토큰 확인은 다른 함수처럼 `getClaims`로 한다(`@supabase/server`의 `user` 모드는 로컬 HS256 토큰을 거절한다).
- `verify_jwt = false`: 로그인 전 메타데이터 요청도 받아야 한다. 호출자는 코드에서 확인한다.
- 익명 계정은 받지 않는다(403). 동의 페이지는 이메일·비밀번호 로그인만 있으니, 앱 설정에서 이메일을 먼저 연결해야 한다.
- scope는 Supabase가 정한 것(`openid email profile phone`)뿐이고 직접 만들 수 없다. 그래서 "읽기만" 같은 권한 구분은 없다.

### 토큰으로 할 수 있는 일

RLS만으로는 이 토큰도 앱과 똑같은 권한을 가진다. 그래서 `client_id`가 있는 토큰은 MCP 서버 말고는 받지 않는다.

| 통로 | 막는 곳 |
| --- | --- |
| 표와 RPC | `public.check_request()`. PostgREST가 요청마다 먼저 부른다(`pgrst.db_pre_request`). MCP가 사용자 토큰으로 부르는 `review_due`만 통과한다 |
| 사진(Storage) | `storage.objects`의 restrictive 정책 `no_oauth_clients` |
| 앱용 Edge Function | `_shared/claims.ts`의 `appUser`. 403 `oauth_token_not_allowed` |
| 비밀번호·이메일 변경 | Supabase Auth가 막는다. 이메일을 포함한 사용자 정보 읽기(`GET /user`, `/oauth/userinfo`)는 된다 |

### 연결 끊기

앱의 설정 → 계정 → 연결된 앱에서 끊는다(`apps/mobile/src/lib/connected-apps.ts`, Supabase Auth의 `GET`·`DELETE /user/oauth/grants`). 끊으면 그 앱의 로그인 세션이 지워져 토큰을 갱신하지 못한다. 이미 받은 토큰은 만료될 때까지 서명이 맞으므로, 요청마다 `public.oauth_session_active`로 세션이 남아 있는지 본다. 없으면 MCP 서버는 401, `review_due`는 403이다. 다시 쓰려면 Claude에서 새로 연결한다.

### 새 RPC를 더할 때

MCP 도구가 새 RPC를 사용자 토큰으로 부르게 되면 `check_request`에도 추가해야 한다. 실제 로그인으로 받은 토큰은 `supabase/scripts/smoke-oauth.sh`가 CI에서 확인한다.

## 도구

| 도구 | 입력 | 하는 일 |
| --- | --- | --- |
| `get_learner` | 없음 | 모국어(뜻을 쓸 언어), 학습 언어와 레벨, 지금 언어, 자동 저장 여부 |
| `save_expressions` | `language`, `expressions[]`(최대 10), `source_text?` | 저장한다. 아래 참고 |
| `get_today_review` | `language?`, `limit`(1~50, 기본 20) | `review_due` 결과에 "앱에 기록되지 않는다"는 안내를 붙인다 |

서버 `instructions`에 순서가 적혀 있다: `get_learner`를 먼저 부른다 → 사용자가 저장해 달라고 할 때만 `save_expressions`를 부른다.

### 저장 (`save_expressions`)
- 품질 규칙은 도구 설명에 있다(`mcp/server.ts`의 `SAVE_RULES`). 추출 프롬프트(extract_v13)와 같은 기준이다.
- 입력은 zod로 모양을 확인한다. 이어서 extract_v13 출력 모양으로 바꿔 `cleanOutput`(소문자화, `in_context` 1개, 읽기, 쉬운 단어 tip 제거, grammar 정리)을 거친다.
- `captures` 1행을 만든다(`source = llm_import`, `source_app = Claude`, `raw_text` = 준 원문 + 거기에 없는 문맥 문장, 1000자까지. 넘으면 준 원문을 줄이고 끝에 `…`를 붙인다).
- 이후는 analyze와 같은 `storeCandidates`를 탄다.
  - 기존 표현과 `norm_key`가 겹치면 match_v1(low)로 뜻을 매칭한다. LLM 호출은 이때만 한다.
  - candidates를 저장한다.
  - 받은 표현이 모두 저장된 뜻이면 재저장(`duplicate`)으로 처리한다. 앱의 분석은 추천 후보만 보지만, 여기서는 사용자가 고른 표현이라 추천이 아닌 새 표현도 버리지 않고 검토 목록에 남긴다.
  - 자동 저장이 켜져 있으면 추천 후보를 바로 저장한다.
  - 둘 다 아니면 검토 목록으로 간다.
- 결과는 홈 배지와 검토 목록에 보인다. `prompt_version`은 `mcp-save-v1`이고 매칭했으면 `+match-v1`이 붙는다. `llm_output.mcp_input`에 받은 입력을 남긴다.
- 처음 보는 언어면 `user_languages`에 A1·자동으로 추가한다(analyze와 같다).

### 복습 (`get_today_review`)
- 언어별로 기한이 된 카드를 준다(표현, 뜻, 읽기, grammar, tip, 최근 예문과 번역). 문제(quiz_items)가 없는 카드도 준다.
- `due_by_lang`으로 다른 언어에 남은 수도 알려 준다.
- 읽기만 한다. 앱의 오늘 목표와 streak, FSRS에는 영향이 없다.

## 설정과 배포

- 로컬(`supabase/config.jsonc`): `auth.oauth_server` 켬, DCR 허용, `functions.mcp.verify_jwt = false`
- 클라우드는 대시보드에서 한 번 설정한다. `config push`는 로컬 `site_url`(127.0.0.1)로 덮어쓰니 쓰지 않는다.
  - Authentication → OAuth Server: 켜기, Dynamic registration 허용, Authorization Path `/oauth/consent`
  - Authentication → URL Configuration: Site URL을 동의 페이지 주소로
  - JWT Keys: 비대칭 키(ES256·RS256)인지 확인
- 동의 페이지 배포: `apps/oauth-consent/README.md`
- 함수와 마이그레이션은 main에 머지하면 CI가 배포한다.

## 테스트

- 단위: `deno test --config capture/deno.json mcp/` (가짜 의존성)
- DB: `supabase/tests/db/mcp.sql` (`review_due`), `oauth_token_scope.sql`
- OAuth 토큰 권한: `supabase/scripts/smoke-oauth.sh` (로컬 스택, CI에서도 돈다)
- 끝까지 해 보기: 배포 뒤 MCP Inspector(`npx @modelcontextprotocol/inspector`)나 `claude mcp add --transport http pqrst <URL>`, 그다음 claude.ai 커스텀 커넥터

## 하지 않는 것

- 채점과 FSRS 기록. 나중에 넣는다면 `apply_review` 경로를 따로 설계한다.
- 대화 전체를 서버에서 분석하는 것. 비용과 개인정보 부담 때문이다.
- 익명 계정 연결
