-- =============================================================================
-- Claude 연동(OAuth) 토큰이 할 수 있는 일을 MCP 도구 세 개로 줄인다.
--   OAuth 토큰은 일반 사용자 토큰(role = authenticated)에 client_id만 더한 것이라, RLS만으로는 앱과 똑같이 모든 표와 사진을 쓸 수 있다.
--   MCP 서버(functions/mcp)는 service role로 읽고 쓰고, 사용자 토큰은 review_due를 부를 때만 쓴다.
--   앱용 Edge Function은 functions/_shared/claims.ts가, 비밀번호·이메일 변경은 Supabase Auth가 막는다.
-- =============================================================================

-- 1. REST·RPC: PostgREST가 요청마다 먼저 부른다. 표마다 정책을 다는 대신 여기서 막아서, 새 표와 RPC도 저절로 막힌다
--    이 함수가 실패하면 앱의 DB 요청도 모두 실패한다. 고칠 때 조심한다
create or replace function public.check_request()
returns void
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'client_id', '') <> ''
     and current_setting('request.path', true) is distinct from '/rpc/review_due' then
    raise sqlstate 'PT403' using message = 'oauth_token_not_allowed';  -- PostgREST가 HTTP 403으로 바꾼다
  end if;
end $$;
revoke execute on function public.check_request() from public;
grant execute on function public.check_request() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'public.check_request';
notify pgrst, 'reload config';

-- 2. Storage는 PostgREST를 거치지 않는다. 기존 정책에 더해 늘 만족해야 하는 조건(restrictive)
create policy "no_oauth_clients" on storage.objects as restrictive for all to authenticated
  using (coalesce((select auth.jwt()) ->> 'client_id', '') = '')
  with check (coalesce((select auth.jwt()) ->> 'client_id', '') = '');
