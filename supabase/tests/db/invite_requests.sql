-- 안내 웹페이지의 iPhone 초대 신청 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/invite_requests.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
\ir lib/helpers.sql
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;
delete from public.invite_requests;

-- 웹페이지(로그인 없음) ------------------------------------------------------------
set local role anon;
select public.request_invite('  Tester@Example.com ', true);
select public.request_invite('tester@example.com', true); -- 다시 신청해도 오류가 없다 (신청했는지 알려 주지 않는다)
select pg_temp.expect_fail('동의하지 않으면 거절', $$select public.request_invite('no@example.com', false)$$, 'consent_required');
select pg_temp.expect_fail('동의 값이 없어도 거절', $$select public.request_invite('no@example.com', null)$$, 'consent_required');
select pg_temp.expect_fail('이메일이 아니면 거절', $$select public.request_invite('not-an-email', true)$$, 'invalid_email');
select pg_temp.expect_fail('빈 값 거절', $$select public.request_invite(null, true)$$, 'invalid_email');
select pg_temp.expect_fail('여러 개를 한 번에 넣으면 거절', $$select public.request_invite('a@example.com,b@example.com', true)$$, 'invalid_email');
select pg_temp.expect_fail('너무 길면 거절', $$select public.request_invite(repeat('a', 250) || '@example.com', true)$$, 'invalid_email');
select pg_temp.expect_fail('anon은 목록을 못 읽음', 'select * from public.invite_requests', 'permission denied');
select pg_temp.expect_fail('anon은 표에 바로 못 씀',
  $$insert into public.invite_requests (email, consented_at) values ('x@example.com', now())$$, 'permission denied');
reset role;

-- 앱 사용자 -----------------------------------------------------------------------
set local role authenticated;
select pg_temp.expect_fail('앱 사용자도 목록을 못 읽음', 'select * from public.invite_requests', 'permission denied');
reset role;

select pg_temp.check('소문자로 하나만 남고, 동의 시각이 있고, 아직 초대 전',
  (select count(*) = 1 and bool_and(email = 'tester@example.com' and consented_at is not null and invited_at is null)
     from public.invite_requests));

-- 하루 상한 -----------------------------------------------------------------------
insert into public.invite_requests (email, consented_at)
  select 'u' || i || '@example.com', now() from generate_series(1, 299) i;
set local role anon;
select pg_temp.expect_fail('하루 300개까지', $$select public.request_invite('late@example.com', true)$$, 'daily_limit');
-- 이미 신청한 이메일도 똑같이 거절한다. 이때만 통과시키면 누가 신청했는지 드러난다
select pg_temp.expect_fail('상한이 차면 이미 신청한 이메일도 같은 응답', $$select public.request_invite('tester@example.com', true)$$, 'daily_limit');
reset role;
update public.invite_requests set created_at = now() - interval '2 days';
set local role anon;
select public.request_invite('late@example.com', true);
reset role;
select pg_temp.check('다음 날에는 다시 받음', exists (select 1 from public.invite_requests where email = 'late@example.com'));
rollback;
