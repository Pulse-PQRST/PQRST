#!/usr/bin/env bash
# 고난도 표현 추출 확인 — 익명 사용자 1명을 만들어 어려운 단어·숙어가 든 문장을 /capture로 보낸다.
#   결과(후보·뜻·난이도)는 DB에서 확인: 마지막에 찍히는 user id로 captures·candidates 조회
#   SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… ./supabase/scripts/eval-hard-words.sh
#   (apps/mobile/.env를 쓰려면: set -a; . apps/mobile/.env; set +a; SUPABASE_URL=$EXPO_PUBLIC_SUPABASE_URL SUPABASE_PUBLISHABLE_KEY=$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY …)
# 자동 저장은 꺼진 채(DB 기본값)라 후보가 pending으로 남는다. 필요: curl, jq
set -euo pipefail
: "${SUPABASE_URL:?}"; : "${SUPABASE_PUBLISHABLE_KEY:?}"
API="$SUPABASE_URL"; KEY="$SUPABASE_PUBLISHABLE_KEY"
LEVEL="${EVAL_LEVEL:-B1}"

SIGNUP=$(curl -sS -X POST "$API/auth/v1/signup" -H "apikey: $KEY" -H 'content-type: application/json' -d '{"data":{"smoke":true}}')
JWT=$(jq -r .access_token <<<"$SIGNUP"); UID_=$(jq -r .user.id <<<"$SIGNUP")
[[ "$JWT" != null ]] || { echo "FAIL signup: $SIGNUP"; exit 1; }

set_lang() {
  curl -sS -o /dev/null -w '%{http_code}' -X PATCH "$API/rest/v1/profiles?id=eq.$UID_" \
    -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' \
    -d "{\"target_lang\":\"$1\",\"level\":\"$LEVEL\",\"ai_consent_at\":\"$(date -u +%FT%TZ)\"}"; echo " profile lang=$1 level=$LEVEL"
}
send() {
  local body; body=$(jq -nc --arg t "$1" '{source:"in_app_text", text:$t}')
  local code; code=$(curl -sS -o /tmp/eval.out -w '%{http_code}' -X POST "$API/functions/v1/capture" \
    -H "apikey: $KEY" -H "authorization: Bearer $JWT" -H 'content-type: application/json' -d "$body")
  echo "$code  ${1:0:60}"
  sleep 1
}

set_lang en
send "The senator's speech was riddled with obfuscation, deliberately sidestepping every pointed question."
send "Her perspicacious remarks cut through the committee's endless equivocation."
send "The treaty's ratification was contingent on a few recalcitrant member states."
send "They tried to placate the irate customers with a perfunctory apology."
send "Ostensibly a charity gala, the event was really a fundraiser for his reelection bid."
send "The novel's denouement felt contrived, as if the author had simply run out of steam."
send "We need to hash out the details before the whole deal falls through."
send "His sycophantic colleagues never dared to gainsay the CEO's quixotic schemes."
send "sycophantic"
send "Despite the ubiquitous hype, the product turned out to be a damp squib."

set_lang es
send "A pesar de su aparente desidia, logró sacar adelante el proyecto a trancas y barrancas."
send "No te andes con rodeos y dime de una vez qué pasó con el presupuesto."
send "El ministro tildó de quimérica la propuesta, aunque varios expertos la consideran ineludible."
send "La reunión fue un despropósito: nadie dio su brazo a torcer."

echo
echo "user $UID_"
