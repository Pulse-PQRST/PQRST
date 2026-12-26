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
select pg_temp.check('oauth token: review_due passes',
  not pg_temp.blocked('{"sub":"a","role":"authenticated","client_id":"c"}', '/rpc/review_due'));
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
