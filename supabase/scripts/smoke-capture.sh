#!/usr/bin/env bash
# /capture 스모크 테스트 — 로컬(`supabase start` + `supabase functions serve`) 또는 dev 프로젝트.
#
#   로컬:  ./supabase/scripts/smoke-capture.sh
#   원격:  SUPABASE_URL=https://<ref>.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_... ./supabase/scripts/smoke-capture.sh
#
# 하는 일: 익명 가입 → 학습 언어 es → 앱 안 텍스트 → capture token 발급 → 공유 텍스트
#          → 잘못된 토큰 401 → 내 captures 목록 확인. 필요: curl, jq
set -euo pipefail

if [[ -z "${SUPABASE_URL:-}" || -z "${SUPABASE_PUBLISHABLE_KEY:-}" ]]; then
  eval "$(supabase status -o env 2>/dev/null)"
  SUPABASE_URL="${SUPABASE_URL:-${API_URL:-}}"
  SUPABASE_PUBLISHABLE_KEY="${SUPABASE_PUBLISHABLE_KEY:-${PUBLISHABLE_KEY:-}}"
fi
: "${SUPABASE_URL:?SUPABASE_URL 필요 (supabase status 확인)}"
: "${SUPABASE_PUBLISHABLE_KEY:?SUPABASE_PUBLISHABLE_KEY 필요 (supabase status 확인)}"
API="$SUPABASE_URL"; KEY="$SUPABASE_PUBLISHABLE_KEY"

step() { printf '\n== %s\n' "$*"; }
expect() { # expect <기대 HTTP 코드> <실제 코드> <본문>
  if [[ "$1" != "$2" ]]; then echo "FAIL: expected $1, got $2: $3"; exit 1; fi
  echo "ok ($2) $3"
}

step "익명 가입"
SIGNUP=$(curl -sS -X POST "$API/auth/v1/signup" -H "apikey: $KEY" -H 'content-type: application/json' -d '{}')
JWT=$(jq -r .access_token <<<"$SIGNUP"); UID_=$(jq -r .user.id <<<"$SIGNUP")
[[ "$JWT" != null ]] || { echo "FAIL: $SIGNUP (config의 enable_anonymous_sign_ins 확인)"; exit 1; }
echo "user $UID_"

step "학습 언어 설정 (profiles는 트리거가 이미 만들었어야 함)"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X PATCH "$API/rest/v1/profiles?id=eq.$UID_" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -H 'prefer: return=representation' -d '{"target_lang":"es","level":"B1"}')
expect 200 "$code" "$(jq -c '.[0] | {target_lang, level}' /tmp/smoke.out)"

step "앱 안 텍스트 (사용자 JWT)"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/capture" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d '{"source":"in_app_text","text":"¿Me pasas la papa, papá?"}')
expect 202 "$code" "$(cat /tmp/smoke.out)"

step "capture token 발급"
TOKEN=$(curl -sS -X POST "$API/rest/v1/rpc/create_capture_token" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d '{"p_label":"smoke"}' | jq -r .)
[[ "$TOKEN" == pqc_* ]] || { echo "FAIL: token=$TOKEN"; exit 1; }
echo "ok ${TOKEN:0:8}…"

step "공유 텍스트 (publishable 키 + capture token, JWT 없음) — 두 번 보내도 1건"
CID=$( (uuidgen 2>/dev/null || cat /proc/sys/kernel/random/uuid) | tr 'A-Z' 'a-z')
for i in 1 2; do
  code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/capture" \
    -H "apikey: $KEY" -H "x-capture-token: $TOKEN" -H 'content-type: application/json' \
    -d "{\"source\":\"share_text\",\"text\":\"Me quedé en blanco.\",\"source_app\":\"Safari\",\"client_capture_id\":\"$CID\"}")
  expect 202 "$code" "$(cat /tmp/smoke.out)"
done

step "잘못된 토큰 → 401"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/capture" \
  -H "apikey: $KEY" -H "x-capture-token: pqc_wrong" -H 'content-type: application/json' \
  -d '{"source":"share_text","text":"x"}')
expect 401 "$code" "$(cat /tmp/smoke.out)"

step "잘못된 JWT → 401"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/capture" \
  -H "apikey: $KEY" -H "authorization: Bearer not.a.jwt" -H 'content-type: application/json' \
  -d '{"source":"in_app_text","text":"x"}')
expect 401 "$code" "$(cat /tmp/smoke.out)"

step "apikey 없음 → 401"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/capture" \
  -H "x-capture-token: $TOKEN" -H 'content-type: application/json' -d '{"source":"share_text","text":"x"}')
expect 401 "$code" "$(cat /tmp/smoke.out)"

step "300자 초과 → 422"
LONG=$(printf 'a%.0s' {1..301})
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/capture" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d "{\"source\":\"in_app_text\",\"text\":\"$LONG\"}")
expect 422 "$code" "$(cat /tmp/smoke.out)"

step "내 captures (2건, status=analyzing — analyze 구현 전)"
curl -sS "$API/rest/v1/captures?select=source,status,raw_text,source_app&order=created_at" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq -c '.[]'
n=$(curl -sS "$API/rest/v1/captures?select=id" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq length)
expect 2 "$n" "captures"

step "share_sent 이벤트 1건 (응답 뒤 백그라운드로 기록)"
sleep 1
n=$(curl -sS "$API/rest/v1/events?select=id&name=eq.share_sent" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq length)
expect 1 "$n" "events"

echo; echo "PASS"
