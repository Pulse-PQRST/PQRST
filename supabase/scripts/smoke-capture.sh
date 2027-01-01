#!/usr/bin/env bash
# /capture 스모크 테스트 — 로컬(`supabase start` + `supabase functions serve`) 또는 dev 프로젝트.
#
#   로컬:  ./supabase/scripts/smoke-capture.sh
#   원격:  SUPABASE_URL=https://<ref>.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_... ./supabase/scripts/smoke-capture.sh
#
# 하는 일: 익명 가입 → 학습 언어 es → 앱 안 텍스트 → capture token 발급 → 공유 텍스트
#          → 잘못된 토큰 401 → 내 captures 목록 → 분석 끝날 때까지 대기 → /analyze 다시 시도
#          → /confirm 직접 입력 → 앱 저장 목록·상세 select → today_quiz → 계정 삭제. 필요: curl, jq, perl
#   만든 계정은 끝에 지운다. 중간에 실패해도 지운다.
#   ANTHROPIC_API_KEY가 함수에 없으면 분석은 failed(llm_missing_api_key)로 끝나는 게 정상.
#   SMOKE_EXPECT_LLM=1이면 분석 성공(done·duplicate)을 요구한다.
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

JWT=""
cleanup() { # 중간에 실패했을 때의 뒷정리. 정상으로 끝나면 마지막 단계가 지우고 JWT를 비운다
  [[ -n "$JWT" && "$JWT" != null ]] || return 0
  local code
  code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$API/functions/v1/delete-account" \
    -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' -d '{}') || true
  if [[ "$code" == 200 ]]; then echo "뒷정리: 스모크 계정 삭제"; else echo "뒷정리 실패 ($code): 계정 $UID_ 가 남음"; fi
}
trap cleanup EXIT

step "익명 가입"
# 매번 새 익명 사용자(검사가 빈 계정을 가정함). user_metadata.smoke=true로 표시해 관리자 웹·SQL에서 구분할 수 있게
SIGNUP=$(curl -sS -X POST "$API/auth/v1/signup" -H "apikey: $KEY" -H 'content-type: application/json' -d '{"data":{"smoke":true}}')
JWT=$(jq -r .access_token <<<"$SIGNUP"); UID_=$(jq -r .user.id <<<"$SIGNUP")
[[ "$JWT" != null ]] || { echo "FAIL: $SIGNUP (config의 enable_anonymous_sign_ins 확인)"; exit 1; }
echo "user $UID_"

step "학습 언어 설정과 동의 (동의하지 않으면 llm_reserve가 AI 호출을 막음. profiles는 트리거가 이미 만들었어야 함)"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X PATCH "$API/rest/v1/profiles?id=eq.$UID_" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -H 'prefer: return=representation' \
  -d "$(jq -nc --arg now "$(date -u +%FT%TZ)" '{target_lang:"es", level:"B1", privacy_consent_at:$now, ai_consent_at:$now}')")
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

step "내 captures (2건)"
curl -sS "$API/rest/v1/captures?select=source,status,raw_text,source_app&order=created_at" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq -c '.[]'
n=$(curl -sS "$API/rest/v1/captures?select=id" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq length)
expect 2 "$n" "captures"

step "share_sent 이벤트 1건 (응답 뒤 백그라운드로 기록)"
sleep 1
n=$(curl -sS "$API/rest/v1/events?select=id&name=eq.share_sent" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq length)
expect 1 "$n" "events"

step "분석 끝날 때까지 (최대 120초)"
for i in $(seq 1 60); do
  left=$(curl -sS "$API/rest/v1/captures?select=id&status=eq.analyzing" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq length)
  [[ "$left" == 0 ]] && break
  sleep 2
done
curl -sS "$API/rest/v1/captures?select=source,status,error&order=created_at" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq -c '.[]'
expect 0 "$left" "analyzing 남은 수"
if [[ "${SMOKE_EXPECT_LLM:-0}" == 1 ]]; then
  bad=$(curl -sS "$API/rest/v1/captures?select=id&status=eq.failed" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq length)
  expect 0 "$bad" "failed 수 (SMOKE_EXPECT_LLM=1)"
  n=$(curl -sS "$API/rest/v1/candidates?select=id" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq length)
  [[ "$n" -ge 1 ]] || { echo "FAIL: candidates 0"; exit 1; }
  echo "ok candidates $n"
fi

INAPP=$(curl -sS "$API/rest/v1/captures?select=id,status&source=eq.in_app_text" -H "apikey: $KEY" -H "authorization: Bearer $JWT")
INAPP_ID=$(jq -r '.[0].id' <<<"$INAPP"); INAPP_STATUS=$(jq -r '.[0].status' <<<"$INAPP")

step "/analyze 다시 시도 (failed일 때만 202, 아니면 409)"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/analyze" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' -d "{\"capture_id\":\"$INAPP_ID\"}")
if [[ "$INAPP_STATUS" == failed ]]; then expect 202 "$code" "$(cat /tmp/smoke.out)"; else expect 409 "$code" "$(cat /tmp/smoke.out)"; fi
for i in $(seq 1 60); do
  st=$(curl -sS "$API/rest/v1/captures?select=status&id=eq.$INAPP_ID" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq -r '.[0].status')
  [[ "$st" != analyzing ]] && break
  sleep 2
done
echo "ok 다시 시도 후 status=$st"

step "/confirm 직접 입력 → 새 표현"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/confirm" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d "{\"capture_id\":\"$INAPP_ID\",\"items\":[{\"expression\":\"papá\",\"context_sentence\":\"¿Me pasas la papa, papá?\",\"senses\":[{\"meaning\":\"아빠\"}]}]}")
expect 200 "$code" "$(jq -c '.items[0] | {expression, outcome}' /tmp/smoke.out)"
outcome=$(jq -r '.items[0].outcome' /tmp/smoke.out)
[[ "$outcome" == new || "$outcome" == new_sense || "$outcome" == resaved ]] || { echo "FAIL outcome=$outcome"; exit 1; }

SENSE=$(jq -r '.items[0].senses[0].sense_id' /tmp/smoke.out)
step "/confirm 같은 글에서 같은 저장이 또 옴 (응답을 못 받고 다시 누름) → 복습을 기록하지 않음"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/confirm" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d "{\"capture_id\":\"$INAPP_ID\",\"items\":[{\"expression\":\"papá\",\"context_sentence\":\"¿Me pasas la papa, papá?\",\"senses\":[{\"meaning\":\"아빠\"}]}]}")
expect 200 "$code" "$(jq -c '.items[0] | {expression, outcome}' /tmp/smoke.out)"
n=$(curl -sS "$API/rest/v1/review_logs?select=id,cards!inner(sense_id)&cards.sense_id=eq.$SENSE" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq length)
[[ "$n" == 0 ]] || { echo "FAIL: 다시 보낸 저장이 복습으로 기록됨 ($n)"; exit 1; }

step "/confirm 다른 글에서 같은 뜻 → resaved (F7)"
SHARE_ID=$(curl -sS "$API/rest/v1/captures?select=id&source=eq.share_text" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq -r '.[0].id')
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/confirm" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d "{\"capture_id\":\"$SHARE_ID\",\"items\":[{\"expression\":\"papá\",\"senses\":[{\"meaning\":\"아빠\",\"matched_sense_id\":\"$SENSE\"}]}]}")
expect 200 "$code" "$(jq -c '.items[0] | {expression, outcome}' /tmp/smoke.out)"
[[ "$(jq -r '.items[0].outcome' /tmp/smoke.out)" == resaved ]] || { echo "FAIL: not resaved"; exit 1; }

step "/confirm 새 표현 하나 더 (재저장한 papá는 Again이라 1분 뒤 due)"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/confirm" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d "{\"capture_id\":\"$INAPP_ID\",\"items\":[{\"expression\":\"pasar\",\"context_sentence\":\"¿Me pasas la papa, papá?\",\"senses\":[{\"meaning\":\"건네주다\"}]}]}")
expect 200 "$code" "$(jq -c '.items[0] | {expression, outcome}' /tmp/smoke.out)"

step "앱이 쓰는 저장 목록·표현 상세 select 그대로 (apps/mobile/src/lib/library.ts) — 400이면 실패"
# select 문자열은 library.ts에서 직접 읽는다 → 앱 select를 바꿔도 스모크가 같이 따라감
LIB="$(dirname "$0")/../../apps/mobile/src/lib/library.ts"
cols() { perl -0ne 'if (/export const '"$1"' =\s*((?:\x27[^\x27]*\x27\s*\+?\s*)+);/) { $x=$1; $x=~s/\x27\s*\+\s*\x27//g; $x=~s/\x27//g; print $x }' "${2:-$LIB}"; }
LIST_COLS=$(cols LIST_COLUMNS); DETAIL_COLS=$(cols DETAIL_COLUMNS)
[[ -n "$LIST_COLS" && -n "$DETAIL_COLS" ]] || { echo "FAIL: library.ts에서 LIST_COLUMNS·DETAIL_COLUMNS를 못 읽음"; exit 1; }
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -G "$API/rest/v1/expressions" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" \
  --data-urlencode "select=$LIST_COLS" --data-urlencode 'lang=eq.es' --data-urlencode 'deleted_at=is.null' \
  --data-urlencode 'order=created_at.desc')
expect 200 "$code" "$(jq -c '[.[] | {text, contexts: ([.senses[].contexts | length] | add)}]' /tmp/smoke.out)"
n=$(jq length /tmp/smoke.out); [[ "$n" -ge 2 ]] || { echo "FAIL: 저장 목록 $n개 (2개 이상이어야)"; exit 1; }
ctx=$(jq '[.[] | select(.text == "papá") | .senses[].contexts | length] | add // 0' /tmp/smoke.out)
[[ "$ctx" -ge 1 ]] || { echo "FAIL: papá 문맥이 senses 아래에 없음"; exit 1; }
EXPR_ID=$(jq -r '.[] | select(.text == "papá") | .id' /tmp/smoke.out | head -1)
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -G "$API/rest/v1/expressions" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" \
  --data-urlencode "select=$DETAIL_COLS" --data-urlencode "id=eq.$EXPR_ID")
expect 200 "$code" "$(jq -c '.[0] | {text, senses: (.senses | length)}' /tmp/smoke.out)"

step "카드 연습이 쓰는 select 그대로 (apps/mobile/src/lib/practice-cards.ts) — 400이면 실패"
PRACTICE="$(dirname "$0")/../../apps/mobile/src/lib/practice-cards.ts"
for name in POOL_COLUMNS CARD_COLUMNS; do
  COLS=$(cols "$name" "$PRACTICE")
  [[ -n "$COLS" ]] || { echo "FAIL: practice-cards.ts에서 $name를 못 읽음"; exit 1; }
  code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -G "$API/rest/v1/senses" \
    -H "apikey: $KEY" -H "authorization: Bearer $JWT" \
    --data-urlencode "select=$COLS" --data-urlencode 'deleted_at=is.null')
  expect 200 "$code" "$name $(jq length /tmp/smoke.out)개"
done

step "9-4 뜻 추가 + 예문 (add_sense RPC 하나로, v3) · 7-2 지난 문맥 (contexts → senses!inner로 거름)"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/rest/v1/rpc/add_sense" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d "{\"p_expression_id\":\"$EXPR_ID\",\"p_meaning\":\"감자(중남미)\",\"p_example\":\"Quiero una papa.\"}")
expect 200 "$code" "$(cat /tmp/smoke.out)"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -G "$API/rest/v1/contexts" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" \
  --data-urlencode 'select=id,sentence,translation,source,source_app,saved_at,senses!inner(meaning,expression_id)' \
  --data-urlencode "senses.expression_id=eq.$EXPR_ID" --data-urlencode 'order=saved_at.desc')
expect 200 "$code" "$(jq -c '[.[] | {sentence, meaning: .senses.meaning}]' /tmp/smoke.out)"
jq -e 'any(.[]; .sentence == "Quiero una papa.")' /tmp/smoke.out >/dev/null || { echo "FAIL: 뜻 추가 예문이 문맥으로 안 들어감"; exit 1; }
code=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$API/rest/v1/contexts" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d "{\"sense_id\":\"$SENSE\",\"source\":\"manual\"}")
[[ "$code" == 401 || "$code" == 403 ]] || { echo "FAIL: 앱 토큰으로 contexts insert가 $code (v3: 막혀야)"; exit 1; }; echo "ok    app cannot insert contexts ($code)"

step "검토 목록: 저장된 후보가 없는 글과 있는 글을 따로 (apps/mobile/src/lib/review.ts fetchInbox)"
total=$(curl -sS "$API/rest/v1/captures?select=id" -H "apikey: $KEY" -H "authorization: Bearer $JWT" | jq length)
sum=0
for q in 'select=id,saved:candidates(id)&saved=is.null' 'select=id,saved:candidates!inner(id)'; do
  code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' "$API/rest/v1/captures?$q&saved.state=eq.saved" -H "apikey: $KEY" -H "authorization: Bearer $JWT")
  expect 200 "$code" "$(jq -c 'map(.saved | length)' /tmp/smoke.out)"
  sum=$((sum + $(jq length /tmp/smoke.out)))
done
[[ "$sum" == "$total" ]] || { echo "FAIL: 두 목록의 합 $sum, 전체 $total"; exit 1; }

step "today_quiz (저장한 표현이 문제로)"
Q=$(curl -sS -X POST "$API/rest/v1/rpc/today_quiz" -H "apikey: $KEY" -H "authorization: Bearer $JWT" \
  -H 'content-type: application/json' -d '{"p_limit":20}')
echo "$Q" | jq -c '.[] | {type, expression, meaning}'
n=$(jq length <<<"$Q"); [[ "$n" -ge 1 ]] || { echo "FAIL: today_quiz 비어 있음"; exit 1; }

step "퀴즈 세션 → /grade (새 카드는 플래시카드, 자가 평가 3) → 완료"
SID=$(curl -sS -X POST "$API/rest/v1/quiz_sessions" -H "apikey: $KEY" -H "authorization: Bearer $JWT" \
  -H 'content-type: application/json' -H 'prefer: return=representation' -d "{\"local_date\":\"$(date +%F)\"}" | jq -r '.[0].id')
QI=$(jq -r '.[0].quiz_item_id' <<<"$Q"); CARD=$(jq -r '.[0].card_id' <<<"$Q"); TYPE=$(jq -r '.[0].type' <<<"$Q")
if [[ "$TYPE" == flashcard ]]; then BODY="{\"quiz_item_id\":\"$QI\",\"card_id\":\"$CARD\",\"session_id\":\"$SID\",\"self_rating\":3,\"latency_ms\":1200}"
else BODY="{\"quiz_item_id\":\"$QI\",\"card_id\":\"$CARD\",\"session_id\":\"$SID\",\"answer_text\":\"\",\"latency_ms\":1200}"; fi
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/grade" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' -d "$BODY")
expect 200 "$code" "$(jq -c '{is_correct, rating, judged_by, next_due}' /tmp/smoke.out)"
DONE=$(curl -sS -X POST "$API/rest/v1/rpc/complete_quiz_session" -H "apikey: $KEY" -H "authorization: Bearer $JWT" \
  -H 'content-type: application/json' -d "{\"p_session_id\":\"$SID\"}")
echo "$DONE" | jq -c .
# v4: 오늘 목표(하루 문제 개수)를 채워야 streak — 1문제만 풀고 복습할 카드가 남았으면 목표 미달·streak 그대로
[[ "$(jq -r .seen_count <<<"$DONE")" == 1 && "$(jq -r .solved_today <<<"$DONE")" == 1 ]] || { echo "FAIL: session $DONE"; exit 1; }
if [[ "$(jq -r .goal_met <<<"$DONE")" == true ]]; then
  [[ "$(jq -r .streak_days <<<"$DONE")" == 1 ]] || { echo "FAIL: goal met but streak $DONE"; exit 1; }
else
  [[ "$(jq -r .streak_days <<<"$DONE")" == 0 ]] || { echo "FAIL: goal not met but streak $DONE"; exit 1; }
fi

step "계정 삭제 (뒷정리)"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' -X POST "$API/functions/v1/delete-account" \
  -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' -d '{}')
expect 200 "$code" "$(cat /tmp/smoke.out)"
code=$(curl -sS -o /tmp/smoke.out -w '%{http_code}' "$API/auth/v1/user" -H "apikey: $KEY" -H "authorization: Bearer $JWT")
expect 403 "$code" "지운 계정 조회 $(jq -r .error_code /tmp/smoke.out)"
JWT=""

echo; echo "PASS"
