#!/usr/bin/env bash
# Claude 연동(OAuth) 토큰 스모크 테스트. 실제 로그인 흐름으로 토큰을 받아서 MCP 도구만 되고 나머지는 막히는지 확인한다.
#   로컬:  ./supabase/scripts/smoke-oauth.sh   (`supabase start` + `supabase functions serve`)
#   원격은 SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY를 준다. 이메일 계정을 하나 만들고 끝에 지운다. OAuth 클라이언트 등록은 남는다.
#   필요: curl, jq, openssl
set -euo pipefail

if [[ -z "${SUPABASE_URL:-}" || -z "${SUPABASE_PUBLISHABLE_KEY:-}" ]]; then
  eval "$(supabase status -o env 2>/dev/null)"
  SUPABASE_URL="${SUPABASE_URL:-${API_URL:-}}"
  SUPABASE_PUBLISHABLE_KEY="${SUPABASE_PUBLISHABLE_KEY:-${PUBLISHABLE_KEY:-}}"
fi
API="${SUPABASE_URL:?SUPABASE_URL 필요}"; KEY="${SUPABASE_PUBLISHABLE_KEY:?SUPABASE_PUBLISHABLE_KEY 필요}"
OUT=$(mktemp); trap 'rm -f "$OUT"' EXIT
REDIRECT=http://localhost:9999/callback

step() { printf '\n== %s\n' "$*"; }
# call <토큰> <메서드> <경로> [curl 인자…] → 본문은 $OUT, 코드는 $CODE
call() {
  local token=$1 method=$2 path=$3; shift 3
  CODE=$(curl -sS -o "$OUT" -w '%{http_code}' -X "$method" "$API$path" -H "apikey: $KEY" -H "authorization: Bearer $token" "$@")
}
expect() { # expect <코드 정규식> <설명>
  [[ "$CODE" =~ ^($1)$ ]] || { echo "FAIL: $2: expected $1, got $CODE: $(head -c 500 "$OUT")"; exit 1; }
  echo "ok ($CODE) $2"
}
JSON=(-H 'content-type: application/json')

step "이메일 계정"
curl -sS -o "$OUT" -X POST "$API/auth/v1/signup" -H "apikey: $KEY" "${JSON[@]}" \
  -d "{\"email\":\"smoke-$(openssl rand -hex 6)@example.com\",\"password\":\"$(openssl rand -hex 12)\",\"data\":{\"smoke\":true}}"
APP=$(jq -r '.access_token // empty' "$OUT"); UID_=$(jq -r '.user.id // empty' "$OUT")
[[ -n "$APP" ]] || { echo "FAIL: $(cat "$OUT")"; exit 1; }
call "$APP" PATCH "/rest/v1/profiles?id=eq.$UID_" "${JSON[@]}" -d '{"target_lang":"es","level":"B1"}'; expect 204 "앱 토큰: 프로필 수정"
call "$APP" POST "/storage/v1/object/captures/$UID_/direct.png" -H 'content-type: image/png' --data-binary 'smoke'; expect '400|403' "저장소에 바로 올리기는 막힘"
printf smoke >"$OUT.png"
call "$APP" POST /functions/v1/capture -F source=in_app_image -F "image=@$OUT.png;type=image/png"; rm -f "$OUT.png"; expect 202 "앱 토큰: 사진 보내기"
FILE="captures/$UID_/$(jq -r .capture_id "$OUT").png"

step "OAuth 로그인 (클라이언트 등록 → 허용 → 토큰)"
VERIFIER=$(openssl rand -hex 32)
CHALLENGE=$(printf %s "$VERIFIER" | openssl dgst -sha256 -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=')
curl -sS -o "$OUT" -X POST "$API/auth/v1/oauth/clients/register" -H "apikey: $KEY" "${JSON[@]}" \
  -d "{\"client_name\":\"smoke\",\"redirect_uris\":[\"$REDIRECT\"],\"token_endpoint_auth_method\":\"none\"}"
CLIENT=$(jq -r '.client_id // empty' "$OUT"); [[ -n "$CLIENT" ]] || { echo "FAIL: $(cat "$OUT")"; exit 1; }
LOCATION=$(curl -sS -o "$OUT" -w '%{redirect_url}' -G "$API/auth/v1/oauth/authorize" -H "apikey: $KEY" \
  --data-urlencode response_type=code --data-urlencode "client_id=$CLIENT" --data-urlencode "redirect_uri=$REDIRECT" \
  --data-urlencode "code_challenge=$CHALLENGE" --data-urlencode code_challenge_method=S256 --data-urlencode state=smoke)
AUTHZ=$(sed -n 's/.*authorization_id=\([^&]*\).*/\1/p' <<<"$LOCATION")
[[ -n "$AUTHZ" ]] || { echo "FAIL: authorize → '$LOCATION' $(cat "$OUT")"; exit 1; }
call "$APP" GET "/auth/v1/oauth/authorizations/$AUTHZ"; expect 200 "동의 페이지: 요청 보기"
call "$APP" POST "/auth/v1/oauth/authorizations/$AUTHZ/consent" "${JSON[@]}" -d '{"action":"approve"}'; expect 200 "동의 페이지: 허용"
CODE_=$(jq -r .redirect_url "$OUT" | sed -n 's/.*[?&]code=\([^&]*\).*/\1/p')
curl -sS -o "$OUT" -X POST "$API/auth/v1/oauth/token" -H "apikey: $KEY" \
  --data-urlencode grant_type=authorization_code --data-urlencode "code=$CODE_" --data-urlencode "client_id=$CLIENT" \
  --data-urlencode "redirect_uri=$REDIRECT" --data-urlencode "code_verifier=$VERIFIER"
OAUTH=$(jq -r '.access_token // empty' "$OUT"); [[ -n "$OAUTH" ]] || { echo "FAIL: token $(cat "$OUT")"; exit 1; }
CLAIM=$(jq -rR 'split(".")[1] | gsub("-";"+") | gsub("_";"/") | . + ("=" * ((4 - length % 4) % 4)) | @base64d | fromjson | .client_id' <<<"$OAUTH")
[[ "$CLAIM" == "$CLIENT" ]] || { echo "FAIL: client_id claim = $CLAIM"; exit 1; }
echo "ok 토큰에 client_id가 있음"

step "MCP 도구는 됨"
mcp() { # mcp <도구> <인자 JSON>
  call "$OAUTH" POST /functions/v1/mcp "${JSON[@]}" -H 'accept: application/json, text/event-stream' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$1\",\"arguments\":$2}}"
  expect 200 "$1"
  if grep -Eq '"isError": ?true|"error": ?\{' "$OUT" || ! grep -q "$3" "$OUT"; then echo "FAIL: $1: $(head -c 800 "$OUT")"; exit 1; fi
}
mcp get_learner '{}' native_lang
mcp save_expressions '{"language":"es","expressions":[{"expression":"hoja","kind":"word","pos":"noun","senses":[{"meaning":"종이"}]}]}' capture_id
mcp get_today_review '{}' due_total

step "그 밖은 막힘"
call "$OAUTH" GET "/rest/v1/captures?select=id"; expect 403 "표 읽기"
call "$OAUTH" PATCH "/rest/v1/profiles?id=eq.$UID_" "${JSON[@]}" -d '{"level":"A1"}'; expect 403 "표 쓰기"
call "$OAUTH" POST /rest/v1/rpc/create_capture_token "${JSON[@]}" -d '{"p_label":"x"}'; expect 403 "공유 토큰 발급"
call "$OAUTH" GET "/storage/v1/object/authenticated/$FILE"; expect '400|403|404' "사진 보기"
call "$OAUTH" DELETE "/storage/v1/object/$FILE"; expect '400|403|404' "사진 지우기"
call "$OAUTH" POST /functions/v1/capture "${JSON[@]}" -d '{"source":"in_app_text","text":"hola"}'; expect 403 "/capture"
call "$OAUTH" POST /functions/v1/delete-account "${JSON[@]}" -d '{}'; expect 403 "계정 삭제"
call "$OAUTH" PUT /auth/v1/user "${JSON[@]}" -d '{"password":"changed-by-oauth"}'; expect '401|403' "비밀번호 바꾸기"

step "앱에서 연결 끊기 → 만료 전 토큰도 바로 막힘"
call "$APP" POST /rest/v1/rpc/connected_app_uris "${JSON[@]}" -d '{}'; expect 200 "연결된 앱의 주소"
[[ "$(jq -r '.[0].redirect_uris' "$OUT")" == *"$REDIRECT"* ]] || { echo "FAIL: $(cat "$OUT")"; exit 1; }
call "$APP" GET /auth/v1/user/oauth/grants; expect 200 "연결 목록"
[[ "$(jq -r '.[0].client.name' "$OUT")" == smoke && "$(jq -r '.[0].granted_at' "$OUT")" == 20* ]] || { echo "FAIL: $(cat "$OUT")"; exit 1; }
call "$APP" DELETE "/auth/v1/user/oauth/grants?client_id=$CLIENT"; expect '200|204' "연결 끊기"
call "$OAUTH" POST /functions/v1/mcp "${JSON[@]}" -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_learner","arguments":{}}}'; expect 401 "끊은 뒤 MCP"
call "$OAUTH" POST /rest/v1/rpc/review_due "${JSON[@]}" -d '{}'; expect 403 "끊은 뒤 복습 조회"

step "앱 토큰은 그대로"
call "$APP" GET "/rest/v1/captures?select=id"; expect 200 "표 읽기"
[[ "$(jq length "$OUT")" == 2 ]] || { echo "FAIL: 앱과 MCP로 저장한 캡처가 2개여야 함: $(cat "$OUT")"; exit 1; }
call "$APP" GET "/storage/v1/object/authenticated/$FILE"; expect 200 "사진 보기"
call "$APP" POST /functions/v1/delete-account "${JSON[@]}" -d '{}'; expect 200 "계정 삭제 (뒷정리)"
printf '\nOK\n'
