-- 의견 보내기(feedback) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/feedback.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
\ir lib/helpers.sql

grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');

set local role anon;
select pg_temp.expect_fail('anon cannot send', $$insert into public.feedback (body) values ('x')$$);
reset role;

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.feedback (body, platform, app_version) values ('좋아요', 'ios', '1.0.0');
-- 답을 받지 못해 다시 보낸 것
insert into public.feedback (body, platform, app_version) values ('좋아요', 'ios', '1.0.0');
insert into public.feedback (body) values ('다른 글');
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
select pg_temp.check('same text again is kept once', (select count(*) from public.feedback
  where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 2);
-- 한 시간이 지나면 같은 글도 새로 받는다. 다른 사람의 같은 글도 받는다
update public.feedback set created_at = now() - interval '2 hours' where body = '좋아요';
set local role authenticated;
insert into public.feedback (body) values ('좋아요');
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.feedback (body) values ('좋아요');
reset role;
select pg_temp.check('later or from someone else is saved', (select count(*) from public.feedback where body = '좋아요') = 3);
delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.check('gone with the account',
  not exists (select 1 from public.feedback where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'));

rollback;
