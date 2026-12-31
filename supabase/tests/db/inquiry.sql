-- 안내 웹페이지의 문의(send_inquiry) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/inquiry.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
\ir lib/helpers.sql
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;
delete from public.feedback;
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001');

-- 웹페이지(로그인 없음) ------------------------------------------------------------
set local role anon;
select public.send_inquiry(' Tester@Example.com ', E'  설치가 안 돼요\n2번에서 멈춰요 ', true);
select public.send_inquiry('tester@example.com', E'설치가 안 돼요\n2번에서 멈춰요', true); -- 답을 받지 못해 다시 보낸 것
select public.send_inquiry('tester@example.com', '다른 문의', true);
select pg_temp.expect_fail('동의하지 않으면 거절', $$select public.send_inquiry('a@example.com', 'x', false)$$, 'consent_required');
select pg_temp.expect_fail('이메일이 아니면 거절', $$select public.send_inquiry('abc', 'x', true)$$, 'invalid_email');
select pg_temp.expect_fail('이메일이 없으면 거절', $$select public.send_inquiry(null, 'x', true)$$, 'invalid_email');
select pg_temp.expect_fail('빈 글 거절', $$select public.send_inquiry('a@example.com', E' \n ', true)$$, 'body_required');
select pg_temp.expect_fail('글이 없으면 거절', $$select public.send_inquiry('a@example.com', null, true)$$, 'body_required');
select pg_temp.expect_fail('1000자를 넘으면 거절', $$select public.send_inquiry('a@example.com', repeat('가', 1001), true)$$, 'body_too_long');
select pg_temp.expect_fail('anon은 읽지 못함', 'select * from public.feedback', 'permission denied');
select pg_temp.expect_fail('anon은 표에 바로 못 씀',
  $$insert into public.feedback (body, email, consented_at) values ('x', 'x@example.com', now())$$, 'permission denied');
reset role;
select pg_temp.check('두 개만 남고 웹에서 온 것으로 적힘',
  (select count(*) = 2 and bool_and(user_id is null and email = 'tester@example.com' and platform = 'web' and consented_at is not null)
     from public.feedback));
select pg_temp.check('줄바꿈은 그대로, 앞뒤 빈칸은 뗌',
  exists (select 1 from public.feedback where body = E'설치가 안 돼요\n2번에서 멈춰요'));

-- 앱의 의견 보내기는 그대로 ------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.feedback (body, platform, app_version) values ('앱 의견', 'ios', '1.0.0');
select pg_temp.expect_fail('앱은 이메일 칸을 못 씀', $$insert into public.feedback (body, email) values ('x', 'x@example.com')$$, 'permission denied');
reset role;
select pg_temp.check('앱 의견에는 보낸 사람이 있음',
  exists (select 1 from public.feedback where body = '앱 의견' and user_id is not null and email is null));
select pg_temp.expect_fail('보낸 사람도 이메일도 없는 글은 없음', $$insert into public.feedback (user_id, body) values (null, 'x')$$, 'feedback_sender');

-- 하루 상한 -----------------------------------------------------------------------
insert into public.feedback (user_id, body, email, consented_at)
  select null, 'n' || i, 'u@example.com', now() from generate_series(1, 198) i;
set local role anon;
select pg_temp.expect_fail('웹 문의는 하루 200개까지', $$select public.send_inquiry('late@example.com', 'x', true)$$, 'daily_limit');
reset role;
set local role authenticated;
insert into public.feedback (body) values ('웹 문의가 꽉 차도 앱 의견은 보냄');
reset role;
rollback;
