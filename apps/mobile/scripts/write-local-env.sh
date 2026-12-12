#!/usr/bin/env bash
# 로컬 Supabase(`supabase start`) 값으로 apps/mobile/.env를 만든다. 어디서 실행해도 된다.
#   ./apps/mobile/scripts/write-local-env.sh
# .env는 커밋하지 않는다(.gitignore). 값을 바꾼 뒤엔 Metro를 캐시 없이 다시 켠다: npx expo start -c
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
cd "$root"
status="$(supabase status -o env 2>/dev/null)" || { echo "supabase가 안 떠 있어요. 레포 루트에서 supabase start 먼저"; exit 1; }
url="$(sed -n 's/^API_URL="\(.*\)"/\1/p' <<<"$status")"
key="$(sed -n 's/^PUBLISHABLE_KEY="\(.*\)"/\1/p' <<<"$status")"
[[ -n "$url" && -n "$key" ]] || { echo "supabase status에서 API_URL·PUBLISHABLE_KEY를 못 찾았어요:"; echo "$status" | sed 's/=.*/=…/'; exit 1; }
printf 'EXPO_PUBLIC_SUPABASE_URL=%s\nEXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\n' "$url" "$key" > "$here/../.env"
echo "apps/mobile/.env 작성: $url (${key:0:16}…)"
