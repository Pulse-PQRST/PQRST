-- 의견 보내기(feedback) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v8_feedback.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;

create function pg_temp.expect_fail(label text, stmt text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'ok    %  (%)', label, sqlerrm; return; end;
  raise exception 'FAIL  % — should have errored', label;
end $$;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;
create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');

set local role anon;
select pg_temp.expect_fail('anon cannot send', $$insert into public.feedback (body) values ('x')$$);
reset role;

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.feedback (body, platform, app_version) values ('좋아요', 'ios', '1.0.0');
select pg_temp.expect_fail('blank rejected', $$insert into public.feedback (body) values (E'  ')$$);
select pg_temp.expect_fail('over 1000 chars rejected', $$insert into public.feedback (body) values (repeat('a', 1001))$$);
select pg_temp.expect_fail('cannot send as someone else',
  $$insert into public.feedback (user_id, body) values ('bbbbbbbb-0000-0000-0000-000000000002', 'x')$$);
select pg_temp.expect_fail('app cannot read', 'select * from public.feedback');
select pg_temp.expect_fail('app cannot update', $$update public.feedback set body = 'y'$$);
select pg_temp.expect_fail('app cannot delete', 'delete from public.feedback');
reset role;
select pg_temp.check('saved with sender', (select count(*) from public.feedback
  where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and body = '좋아요' and platform = 'ios' and app_version = '1.0.0') = 1);
delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.check('gone with the account',
  not exists (select 1 from public.feedback where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'));

rollback;
