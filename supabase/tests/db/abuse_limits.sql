-- 계정을 지워도 남는 AI 비용, 앱이 바로 쓰는 표의 하루 상한 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/abuse_limits.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
\ir lib/helpers.sql
grant execute on all functions in schema pg_temp to authenticated;
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
update public.profiles set ai_consent_at = now(), target_lang = 'en'
 where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');

create function pg_temp.fails(q text, want text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return sqlerrm like want;
end $$;
grant execute on function pg_temp.fails(text, text) to authenticated;

-- AI 비용 ----------------------------------------------------------------------
delete from public.llm_calls; delete from public.llm_holds;
select public.llm_reserve('bbbbbbbb-0000-0000-0000-000000000002', 'claude-haiku-5-5', 0, 100000);
delete from auth.users where id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.check('부르는 중에 계정을 지워도 잡은 금액이 남음',
  (select count(*) = 1 and bool_and(user_id is null and amount_usd > 0) from public.llm_holds));

-- 앱이 바로 쓰는 표 ---------------------------------------------------------------
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-000000000001", "role": "authenticated"}';
set local role authenticated;
insert into public.events (name) select 'x' from generate_series(1, 1000);
select pg_temp.check('이벤트는 하루 1,000개까지', pg_temp.fails($$insert into public.events (name) values ('x')$$, 'daily_limit'));
select pg_temp.check('긴 이벤트는 거절',
  pg_temp.fails($$insert into public.events (name, props) values ('x', jsonb_build_object('a', repeat('x', 2000)))$$, '%events_props_len%'));
insert into public.feedback (body) select 'x' || i from generate_series(1, 30) i;
select pg_temp.check('의견은 하루 30개까지', pg_temp.fails($$insert into public.feedback (body) values ('x')$$, 'daily_limit'));
insert into public.quiz_sessions (local_date, started_at) select current_date, '2020-01-01' from generate_series(1, 300);
select pg_temp.check('학습은 하루 300번까지, 시작 시각을 속여도 셈',
  pg_temp.fails($$insert into public.quiz_sessions (local_date, started_at) values (current_date, '2020-01-01')$$, 'daily_limit'));

-- 공유 토큰 ----------------------------------------------------------------------
select pg_temp.check('공유 토큰 표에는 바로 쓸 수 없음',
  pg_temp.fails($$insert into public.capture_tokens (token_hash) values (repeat('0', 64))$$, 'permission denied%')
  and pg_temp.fails($$update public.capture_tokens set label = 'x'$$, 'permission denied%')
  and pg_temp.fails($$delete from public.capture_tokens$$, 'permission denied%'));
select public.create_capture_token(repeat('x', 100000));
select pg_temp.check('긴 이름은 자름', (select length(label) = 40 from public.capture_tokens));
select public.create_capture_token('x') from generate_series(1, 49);
select pg_temp.check('공유 토큰은 하루 50개까지', pg_temp.fails($$select public.create_capture_token('x')$$, 'daily_limit'));
reset role;

-- 서버 --------------------------------------------------------------------------
insert into public.events (user_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'server');
select pg_temp.check('서버가 남기는 이벤트는 막지 않음', exists (select 1 from public.events where name = 'server'));
insert into public.captures (user_id, lang, source)
  select 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'llm_import' from generate_series(1, 200);
select pg_temp.check('Claude로 저장하기는 하루 200번까지',
  pg_temp.fails($$insert into public.captures (user_id, lang, source) values ('aaaaaaaa-0000-0000-0000-000000000001', 'en', 'llm_import')$$, 'daily_limit'));
rollback;
