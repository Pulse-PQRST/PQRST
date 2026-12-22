-- 온보딩 전 로그(install_events)와 주 단위 리텐션(admin.retention_weekly) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v5_onboarding_retention.sql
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

delete from public.install_events;
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');

-- ---------------- 로그인 전 (anon) ----------------
set local role anon;
select public.log_install_events('11111111-0000-0000-0000-000000000001', '[
  {"name":"install_opened","props":{"platform":"ios"}},
  {"name":"onboarding_view","props":{"platform":"ios","step":"lang","index":1,"email":"a@b.c"}},
  {"name":"onboarding_view","props":{"platform":"ios","step":"level","index":2}},
  {"name":"hacked","props":{}}]');
select public.log_install_events('11111111-0000-0000-0000-000000000002', '[
  {"name":"install_opened","props":{"platform":"android"}},
  {"name":"onboarding_view","props":{"step":"lang","index":1},"client_ts":"not a date"}]');
select public.log_install_events('11111111-0000-0000-0000-000000000003', '[{"name":"install_opened","props":{"dev":true}}]');
select pg_temp.expect_fail('anon cannot read install_events', 'select * from public.install_events');
select pg_temp.expect_fail('anon cannot insert install_events directly',
  $$insert into public.install_events (install_id, name) values (gen_random_uuid(), 'install_opened')$$);
select pg_temp.expect_fail('more than 20 events rejected',
  $$select public.log_install_events(gen_random_uuid(), (select jsonb_agg('{"name":"install_opened"}'::jsonb) from generate_series(1, 21)))$$);
select pg_temp.expect_fail('non-array rejected', $$select public.log_install_events(gen_random_uuid(), '{}')$$);
reset role;
select pg_temp.check('unknown event name dropped', (select count(*) from public.install_events where install_id = '11111111-0000-0000-0000-000000000001') = 3);
select pg_temp.check('unknown props (email) dropped', not exists (select 1 from public.install_events where props ? 'email'));

-- ---------------- 계정이 생기면 이어 붙임 ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.log_install_events('11111111-0000-0000-0000-000000000001', '[{"name":"onboarding_done","props":{"account":"email"}}]');
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select public.log_install_events('11111111-0000-0000-0000-000000000001');
reset role;
select pg_temp.check('install linked to the first user only',
  (select count(*) = 4 and bool_and(user_id = 'aaaaaaaa-0000-0000-0000-000000000001') from public.install_events
    where install_id = '11111111-0000-0000-0000-000000000001'));

-- 설치마다 300행까지
set local role anon;
do $$ begin
  for i in 1..16 loop
    perform public.log_install_events('11111111-0000-0000-0000-000000000004',
      (select jsonb_agg('{"name":"onboarding_view","props":{"dev":true}}'::jsonb) from generate_series(1, 20)));
  end loop;
end $$;
reset role;
select pg_temp.check('at most 300 rows per install',
  (select count(*) from public.install_events where install_id = '11111111-0000-0000-0000-000000000004') = 300);

-- ---------------- view ----------------
set local role service_role;
select pg_temp.check('installs: dev build excluded', (select count(*) from admin.installs) = 2);
select pg_temp.check('installs: finished with email account',
  (select done and account = 'email' and last_step = 'level' from admin.installs where install_id = '11111111-0000-0000-0000-000000000001'));
select pg_temp.check('installs: dropped at lang',
  (select not done and last_step = 'lang' from admin.installs where install_id = '11111111-0000-0000-0000-000000000002'));
select pg_temp.check('install_funnel: open 2, lang 2, level 1, done 1',
  (select array_agg(installs order by step_no) from admin.install_funnel) = array[2, 2, 1, 1]::bigint[]);
reset role;

-- ---------------- 주 단위 리텐션 ----------------
-- 다른 데이터와 안 섞이게 아주 옛날 주로 만든다. 2020-01-06은 월요일
update public.profiles set created_at = '2020-01-08 12:00+09' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
-- UTC로는 일요일(01-12)이지만 서울은 월요일(01-13) → 다음 주 코호트
update public.profiles set created_at = '2020-01-12 16:00+00' where id = 'bbbbbbbb-0000-0000-0000-000000000002';
insert into public.events (user_id, name, created_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'app_opened', '2020-01-08 12:00+09'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'app_opened', '2020-01-20 12:00+09'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'app_opened', '2020-01-21 12:00+09');
insert into public.quiz_sessions (user_id, local_date, completed_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '2020-01-26', '2020-01-26 12:00+09'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '2020-01-15', null);
set local role service_role;
select pg_temp.check('week 0, 1, 2 active = 1, 0, 1 (한 주에 여러 번 와도 1명)',
  (select array_agg(active_users order by week_no) from admin.retention_weekly
    where cohort_week = '2020-01-06' and week_no <= 2) = array[1, 0, 1]::bigint[]);
select pg_temp.check('quiz counts only completed sessions; Sunday belongs to the same week',
  (select array_agg(quiz_users order by week_no) from admin.retention_weekly
    where cohort_week = '2020-01-06' and week_no <= 2) = array[0, 0, 1]::bigint[]);
select pg_temp.check('cohort week uses Asia/Seoul',
  (select users = 1 and is_complete from admin.retention_weekly where cohort_week = '2020-01-13' and week_no = 0));
select pg_temp.check('current week is not complete',
  (select bool_and(not is_complete) from admin.retention_weekly
    where week_start = date_trunc('week', now() at time zone 'Asia/Seoul')::date));
reset role;
set local role authenticated;
select pg_temp.expect_fail('app cannot read admin.retention_weekly', 'select * from admin.retention_weekly');
reset role;

\o
\echo 'v5 onboarding/retention ok'
rollback;
