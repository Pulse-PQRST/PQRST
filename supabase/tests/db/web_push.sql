-- 웹 알림(push_subscriptions, push_queue, sync_push_plan, claim_push, push_tick) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/web_push.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
\ir lib/helpers.sql
create function pg_temp.sub(p_name text, p_host text default 'web.push.apple.com') returns void language sql as $$
  select public.save_push_subscription('https://' || p_host || '/' || p_name, repeat('B', 87), repeat('a', 22)) $$;
create function pg_temp.item(p_at timestamptz, p_title text default '제목') returns jsonb language sql as $$
  select jsonb_build_object('at', p_at, 'title', p_title, 'body', '본문', 'kind', 'expression', 'copy', 'review1') $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');

-- ---------------- 권한 ----------------
set local role anon;
select pg_temp.expect_fail('로그인 없이 구독 못 함', $$select pg_temp.sub('x')$$, 'permission denied');
select pg_temp.expect_fail('로그인 없이 계획 못 올림', $$select public.sync_push_plan('[]')$$, 'permission denied');
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.expect_fail('앱은 구독 표를 못 읽음', 'select * from public.push_subscriptions', 'permission denied');
select pg_temp.expect_fail('앱은 예약 표를 못 읽음', 'select * from public.push_queue', 'permission denied');
select pg_temp.expect_fail('앱은 보낼 것을 못 집음', 'select * from public.claim_push(10)', 'permission denied');
select pg_temp.expect_fail('앱은 정기 실행을 못 부름', 'select public.push_tick()', 'permission denied');

-- ---------------- 구독 ----------------
select pg_temp.expect_fail('다른 서버 주소는 거절', $$select pg_temp.sub('x', 'example.com')$$, 'endpoint_check');
select pg_temp.expect_fail('비슷하게 꾸민 주소도 거절', $$select pg_temp.sub('x', 'web.push.apple.com.example.com')$$, 'endpoint_check');
select pg_temp.expect_fail('@로 속인 주소도 거절', $$select pg_temp.sub('x', 'web.push.apple.com@example.com')$$, 'endpoint_check');
select pg_temp.check('구독이 없으면 계획을 넣지 않음',
  public.sync_push_plan(jsonb_build_array(pg_temp.item(now() + interval '1 hour'))) = 0);
select pg_temp.sub('a1');
select pg_temp.sub('a1'); -- 앱을 열 때마다 다시 보낸다
select pg_temp.sub('a2', 'fcm.googleapis.com');
reset role;
select pg_temp.check('같은 기기는 한 줄', (select count(*) from public.push_subscriptions) = 2);

-- ---------------- 계획 ----------------
set local role authenticated;
select pg_temp.check('지난 것과 너무 먼 것은 빼고 넣음', public.sync_push_plan(jsonb_build_array(
  pg_temp.item(now() - interval '1 minute'), pg_temp.item(now() + interval '1 hour'), pg_temp.item(now() + interval '10 days'))) = 1);
select pg_temp.check('다시 올리면 앞의 것은 사라짐', public.sync_push_plan(jsonb_build_array(
  pg_temp.item(now() + interval '2 hours', '가'), pg_temp.item(now() + interval '3 hours', '나'))) = 2);
select pg_temp.expect_fail('목록이 아니면 거절', $$select public.sync_push_plan('{}')$$, 'invalid_plan');
select pg_temp.expect_fail('null도 거절', $$select public.sync_push_plan(null)$$, 'invalid_plan');
select pg_temp.expect_fail('40개를 넘으면 거절',
  $$select public.sync_push_plan((select jsonb_agg(pg_temp.item(now() + interval '1 hour')) from generate_series(1, 41)))$$, 'plan_too_long');
select pg_temp.expect_fail('긴 제목 거절',
  $$select public.sync_push_plan(jsonb_build_array(pg_temp.item(now() + interval '1 hour', repeat('가', 121))))$$, 'title_check');
reset role;
select pg_temp.check('거절하면 앞의 계획이 그대로', (select string_agg(title, '' order by send_at) from public.push_queue) = '가나');

-- ---------------- 보내기 ----------------
update public.push_queue set send_at = now() - interval '1 minute' where title = '가';
insert into public.push_queue (user_id, send_at, title, body, kind, copy, sent_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '31 minutes', '늦음', '', 'streak', 'x', null),
  ('aaaaaaaa-0000-0000-0000-000000000001', now() - interval '8 days', '옛 기록', '', 'streak', 'x', now() - interval '8 days');
set local role service_role;
create temp table claimed as select * from public.claim_push(100);
select pg_temp.check('시각이 된 것만, 기기마다 한 번', (select count(*) = 2 and bool_and(title = '가') from claimed));
select pg_temp.check('다시 집으면 없음', not exists (select 1 from public.claim_push(100)));
reset role;
select pg_temp.check('늦은 것과 옛 기록은 지움', (select string_agg(title, '' order by send_at) from public.push_queue) = '가나');
set local role authenticated;
select public.sync_push_plan('[]');
reset role;
select pg_temp.check('보낸 기록은 계획을 바꿔도 남음', (select string_agg(title, '') from public.push_queue) = '가');

-- ---------------- 정기 실행 ----------------
select pg_temp.check('5분마다 한 번 등록됨', (select count(*) from cron.job where jobname = 'push-send' and schedule = '*/5 * * * *') = 1);
update public.push_queue set sent_at = null;
select public.push_tick();
select pg_temp.check('비밀 값이 없으면 부르지 않음', (select count(*) from net.http_request_queue) = 0);
select vault.create_secret('http://127.0.0.1:9/push-send', 'push_send_url');
select vault.create_secret('s3cret', 'push_send_secret');
select public.push_tick();
select pg_temp.check('보낼 것이 있으면 비밀 값을 붙여 부름',
  (select count(*) = 1 and bool_and(headers ->> 'x-push-secret' = 's3cret') from net.http_request_queue));
update public.push_queue set sent_at = now();
select public.push_tick();
select pg_temp.check('보낼 것이 없으면 부르지 않음', (select count(*) from net.http_request_queue) = 1);

-- ---------------- 계정 ----------------
set local role authenticated;
select public.sync_push_plan(jsonb_build_array(pg_temp.item(now() + interval '1 hour', '다')));
select public.delete_push_subscription('https://web.push.apple.com/a1');
reset role;
select pg_temp.check('기기가 남아 있으면 계획도 남음', exists (select 1 from public.push_queue where title = '다'));
set local role authenticated;
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select public.delete_push_subscription('https://fcm.googleapis.com/a2');
reset role;
select pg_temp.check('남의 구독은 못 지움', (select count(*) from public.push_subscriptions) = 1);
set local role authenticated;
select pg_temp.sub('a2', 'fcm.googleapis.com');
reset role;
select pg_temp.check('같은 기기에서 계정을 바꾸면 새 계정의 것',
  (select string_agg(user_id::text, ',') from public.push_subscriptions) = 'bbbbbbbb-0000-0000-0000-000000000002');
set local role authenticated;
select public.sync_push_plan(jsonb_build_array(pg_temp.item(now() + interval '1 hour', '라')));
select public.delete_push_subscription('https://fcm.googleapis.com/a2');
reset role;
select pg_temp.check('마지막 기기를 지우면 보낼 것도 지움', not exists (select 1 from public.push_queue where title = '라'));
set local role authenticated;
select pg_temp.sub('b' || n) from generate_series(1, 7) n;
reset role;
select pg_temp.check('한 사람에 5대까지', (select count(*) from public.push_subscriptions) = 5);
insert into public.push_queue (user_id, send_at, title, body, kind, copy)
  values ('bbbbbbbb-0000-0000-0000-000000000002', now(), '마', '', 'streak', 'x');
delete from auth.users where id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.check('계정을 지우면 같이 지워짐',
  not exists (select 1 from public.push_subscriptions) and not exists (select 1 from public.push_queue where title = '마'));
rollback;
