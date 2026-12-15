#!/usr/bin/env bash
# 이메일 인증 없이 테스트 계정 만들기 (Auth Admin API, email_confirm: true) — 개발용 고정 계정·관리자 계정용
#
#   ./supabase/scripts/create-dev-user.sh <이메일>            # 개발용 고정 계정 (apps/mobile/.env.local에 넣을 것)
#   ./supabase/scripts/create-dev-user.sh <이메일> --admin    # 관리자 웹 계정 (app_metadata.role = admin)
#
# 비밀번호는 실행 중에 묻는다 (화면·셸 기록에 안 남게). 이미 있는 이메일이면 비밀번호·인증·role만 맞춘다.
# 필요한 값: SUPABASE_URL, SUPABASE_SECRET_KEY(sb_secret_…, 서버 전용 — 커밋 금지)
#   둘 다 없으면 관리자 레포의 .env.local(NEXT_PUBLIC_SUPABASE_URL·SUPABASE_SECRET_KEY)에서 읽는다.
#   위치: ADMIN_ENV_FILE, 없으면 이 레포 옆의 ../PQRST_admin/.env.local (관리자 웹은 12/15 별도 레포). 필요: curl, jq
set -euo pipefail

EMAIL="${1:-}"; FLAG="${2:-}"
[[ "$EMAIL" == *@* ]] || { echo "사용법: $0 <이메일> [--admin]"; exit 1; }

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ADMIN_ENV_FILE="${ADMIN_ENV_FILE:-$ROOT/../PQRST_admin/.env.local}"
if [[ -z "${SUPABASE_URL:-}" || -z "${SUPABASE_SECRET_KEY:-}" ]] && [[ -f "$ADMIN_ENV_FILE" ]]; then
  set -a; source "$ADMIN_ENV_FILE"; set +a
  SUPABASE_URL="${SUPABASE_URL:-${NEXT_PUBLIC_SUPABASE_URL:-}}"
fi
: "${SUPABASE_URL:?SUPABASE_URL 필요 (https://<ref>.supabase.co)}"
: "${SUPABASE_SECRET_KEY:?SUPABASE_SECRET_KEY 필요 (대시보드 Project Settings → API Keys의 secret 키)}"
API="$SUPABASE_URL/auth/v1/admin"
H=(-H "apikey: $SUPABASE_SECRET_KEY" -H "authorization: Bearer $SUPABASE_SECRET_KEY" -H 'content-type: application/json')

read -rsp "비밀번호 (8자 이상): " PW; echo
[[ ${#PW} -ge 8 ]] || { echo "8자 이상이어야 해요"; exit 1; }

META='{}'; [[ "$FLAG" == --admin ]] && META='{"role":"admin"}'
BODY=$(jq -n --arg e "$EMAIL" --arg p "$PW" --argjson m "$META" '{email:$e, password:$p, email_confirm:true, app_metadata:$m}')
OUT="$(mktemp)"; trap 'rm -f "$OUT"' EXIT
show() { jq -r '.email + "  id=" + .id + "  role=" + (.app_metadata.role // "-")' "$OUT"; }

code=$(curl -sS -o "$OUT" -w '%{http_code}' -X POST "$API/users" "${H[@]}" -d "$BODY")
if [[ "$code" == 200 || "$code" == 201 ]]; then echo "만듦: $(show)"; exit 0; fi

# 이미 있으면 찾아서 비밀번호·인증·role만 맞춤
if jq -e '.error_code == "email_exists" or ((.msg // .message // "") | test("already"))' "$OUT" >/dev/null 2>&1; then
  ID=""
  for page in $(seq 1 20); do
    ID=$(curl -sS "$API/users?page=$page&per_page=200" "${H[@]}" \
      | jq -r --arg e "$EMAIL" '.users[]? | select((.email // "") | ascii_downcase == ($e | ascii_downcase)) | .id' | head -1)
    [[ -n "$ID" ]] && break
  done
  [[ -n "$ID" ]] || { echo "이미 있는 이메일인데 찾지 못했어요"; exit 1; }
  code=$(curl -sS -o "$OUT" -w '%{http_code}' -X PUT "$API/users/$ID" "${H[@]}" -d "$BODY")
  [[ "$code" == 200 ]] || { echo "FAIL ($code): $(cat "$OUT")"; exit 1; }
  echo "고침(이미 있던 계정): $(show)"; exit 0
fi
echo "FAIL ($code): $(cat "$OUT")"; exit 1
