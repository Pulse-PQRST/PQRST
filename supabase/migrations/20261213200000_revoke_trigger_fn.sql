-- 트리거 함수는 RPC로 부를 일이 없음 — Supabase 보안 경고(0028·0029) 정리 (v2의 전환기 트리거)
revoke execute on function public.sync_user_language_from_profile() from public, anon, authenticated;
