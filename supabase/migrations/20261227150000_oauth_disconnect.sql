-- 앱에서 Claude 연결을 끊으면 바로 막는다 (docs/bugfix-plan.md PR 8 #7)
--   연결 끊기(DELETE /auth/v1/user/oauth/grants)는 그 앱의 로그인 세션을 지운다. 새 토큰은 못 받지만
--   이미 받은 토큰은 만료될 때까지(보통 1시간) 서명이 맞다. 그래서 세션이 남아 있는지 요청마다 본다

-- 토큰이 가리키는 연결이 살아 있는지
create function public.oauth_session_active(p_user_id uuid, p_client_id uuid, p_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.sessions s
     where s.id = p_session_id and s.user_id = p_user_id and s.oauth_client_id = p_client_id)
$$;
revoke execute on function public.oauth_session_active(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.oauth_session_active(uuid, uuid, uuid) to service_role;

-- 20261227120000과 같고, review_due도 연결이 살아 있을 때만 통과시킨다
--   security definer: 앱 사용자는 oauth_session_active를 직접 부를 수 없다
create or replace function public.check_request()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if coalesce(v_claims ->> 'client_id', '') = '' then
    return;
  end if;
  if current_setting('request.path', true) is distinct from '/rpc/review_due' then
    raise sqlstate 'PT403' using message = 'oauth_token_not_allowed';  -- PostgREST가 HTTP 403으로 바꾼다
  end if;
  if not public.oauth_session_active((v_claims ->> 'sub')::uuid, (v_claims ->> 'client_id')::uuid, (v_claims ->> 'session_id')::uuid) then
    raise sqlstate 'PT403' using message = 'oauth_disconnected';
  end if;
end $$;
