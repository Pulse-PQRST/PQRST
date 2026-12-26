-- Claude 연동(OAuth) 토큰 제한 테스트. 전부 rollback한다. 실제 토큰으로는 scripts/smoke-oauth.sh가 확인한다
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v17_oauth_token_scope.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;

-- 요청 하나를 흉내 내고 check_request가 막는지
create function pg_temp.blocked(claims text, path text) returns boolean language plpgsql as $$
begin
  perform set_config('request.jwt.claims', claims, true), set_config('request.path', path, true);
  perform public.check_request();
  return false;
exception when sqlstate 'PT403' then
  return true;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- 살아 있는 연결 하나
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_type, token_endpoint_auth_method)
values ('cccccccc-0000-0000-0000-000000000001', 'dynamic', 'https://claude.ai/api/mcp/auth_callback', 'authorization_code', 'public', 'none');
insert into auth.sessions (id, user_id, oauth_client_id)
values ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001');
create function pg_temp.oauth(p_sub text, p_session text) returns text language sql as $$
  select jsonb_build_object('sub', p_sub, 'role', 'authenticated', 'client_id', 'cccccccc-0000-0000-0000-000000000001', 'session_id', p_session)::text $$;
grant execute on function pg_temp.oauth(text, text) to authenticated;

select pg_temp.check('PostgREST calls check_request before every request',
  (select 'pgrst.db_pre_request=public.check_request' = any (s.setconfig)
     from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'authenticator' and s.setdatabase = 0));

set local role authenticated;
select pg_temp.check('app session: table and rpc pass',
  not pg_temp.blocked('{"sub":"a","role":"authenticated"}', '/captures')
  and not pg_temp.blocked('{"sub":"a","role":"authenticated"}', '/rpc/create_capture_token'));
select pg_temp.check('oauth token: tables and other rpcs are blocked',
  pg_temp.blocked('{"sub":"a","role":"authenticated","client_id":"c"}', '/captures')
  and pg_temp.blocked('{"sub":"a","role":"authenticated","client_id":"c"}', '/rpc/create_capture_token')
  and pg_temp.blocked('{"sub":"a","role":"authenticated","client_id":"c"}', '/')
  and pg_temp.blocked('{"sub":"a","role":"authenticated","client_id":"c"}', null));
select pg_temp.check('oauth token: review_due passes while connected',
  not pg_temp.blocked(pg_temp.oauth('aaaaaaaa-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001'), '/rpc/review_due'));
select pg_temp.check('oauth token: another user, an unknown session or no session is blocked',
  pg_temp.blocked(pg_temp.oauth('bbbbbbbb-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000001'), '/rpc/review_due')
  and pg_temp.blocked(pg_temp.oauth('aaaaaaaa-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000009'), '/rpc/review_due')
  and pg_temp.blocked(pg_temp.oauth('aaaaaaaa-0000-0000-0000-000000000001', null), '/rpc/review_due'));
select pg_temp.check('the app cannot ask about sessions itself',
  not has_function_privilege('authenticated', 'public.oauth_session_active(uuid, uuid, uuid)', 'execute'));
reset role;
delete from auth.sessions where id = 'dddddddd-0000-0000-0000-000000000001'; -- 앱에서 연결 끊기
set local role authenticated;
select pg_temp.check('oauth token: blocked right after disconnecting',
  pg_temp.blocked(pg_temp.oauth('aaaaaaaa-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001'), '/rpc/review_due'));
reset role;
set local role anon;
select pg_temp.check('no token (anon): passes', not pg_temp.blocked('', '/rpc/log_install_events') and not pg_temp.blocked('{"role":"anon"}', '/'));
reset role;
set local role service_role;
select pg_temp.check('server key: passes', not pg_temp.blocked('{"role":"service_role"}', '/captures'));
reset role;

select pg_temp.check('storage: a restrictive policy covers every command',
  (select count(*) = 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'no_oauth_clients' and permissive = 'RESTRICTIVE' and cmd = 'ALL'));

rollback;
