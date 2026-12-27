-- 관리자 view 테스트 — service_role만 읽고, 숫자가 원본 테이블과 맞는지. 전부 rollback.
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
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
update public.profiles set target_lang = 'es', onboarded_at = now();
insert into public.user_languages (user_id, lang, level) values ('aaaaaaaa-0000-0000-0000-000000000001', 'es', 'A2')
  on conflict (user_id, lang) do update set level = 'A2';
insert into public.captures (id, user_id, lang, source, raw_text, status, error, analyzed_at, created_at) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'share_text', 'a', 'done', null, now(), now() - interval '4 seconds'),
  ('c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'share_text', 'b', 'failed', 'llm_http_529', now(), now() - interval '2 seconds'),
  ('c0000000-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000002', 'en', 'in_app_text', 'c', 'done', null, now(), now() - interval '8 seconds');
update public.captures set analysis_started_at = created_at;
insert into public.expressions (id, user_id, lang, text) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'papel');
insert into public.senses (expression_id, user_id, meaning, cefr_level) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '역할', 'B1'),
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '종이', 'A1');
insert into public.events (user_id, name, props) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'onboarding_step', '{"step":"0-1","action":"next"}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'onboarding_step', '{"step":"0-2","action":"next","lang":"es"}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'share_opened', '{}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'share_sent', '{}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'app_opened', '{"from":"share"}'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'sense_edited', '{"where":"review"}');
-- v2: 개발 계정(이메일) — 통계에서 빠져야 함. 공유 시트 이벤트는 앱을 열 때 늦게 올라옴(client_ts 이틀 전)
insert into auth.users (id, email) values ('dddddddd-0000-0000-0000-000000000004', 'dev@example.com');
insert into public.captures (user_id, lang, source, raw_text, status, analyzed_at) values
  ('dddddddd-0000-0000-0000-000000000004', 'es', 'in_app_text', 'dev', 'done', now());
insert into public.events (user_id, name, props, client_ts) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'share_cancelled', '{}', now() - interval '2 days'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'share_selection', '{"sentences_total":4,"sentences_selected":1,"edited":true}', now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'setting_changed', '{"key":"quiz_size","from":10,"to":15}', now()),
  ('dddddddd-0000-0000-0000-000000000004', 'setting_changed', '{"key":"quiz_size","from":10,"to":20}', now());
insert into public.llm_calls (user_id, fn, model, input_tokens, output_tokens, ok, latency_ms) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'analyze', 'claude-haiku-5-5', 2000, 1000, true, 4000),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'analyze', 'claude-haiku-5-5', 1000, 0, false, 9000);

set local role service_role;
select pg_temp.check('daily_overview today: 2 new users, 3 captures, 1 failed, cost = sum(llm_calls)',
  (select new_users = 2 and captures = 3 and captures_failed = 1 and dau = 2
            and llm_cost_usd = (select sum(cost_usd) from public.llm_calls)
     from admin.daily_overview where day = (now() at time zone 'Asia/Seoul')::date));
select pg_temp.check('daily_overview has 90 days', (select count(*) from admin.daily_overview) = 90);
select pg_temp.check('capture_stats: es share_text 2 total, 1 failed, p50 3s',
  (select total = 2 and failed = 1 and p50_secs = 3.0 from admin.capture_stats where lang = 'es' and source = 'share_text'));
select pg_temp.check('analysis_errors groups by error', (select n from admin.analysis_errors where error = 'llm_http_529') = 1);
select pg_temp.check('onboarding_funnel', (select users from admin.onboarding_funnel where step = '0-2' and action = 'next') = 1);
select pg_temp.check('share_funnel', (select opened = 1 and sent = 1 and app_opened_from_share = 1 and cancelled = 0
  and selection_sentences_selected = 1 and selection_sentences_total = 4 and selection_edited = 1
  from admin.share_funnel where day = (now() at time zone 'Asia/Seoul')::date));
select pg_temp.check('share_funnel uses client_ts (late-flushed share event lands 2 days ago)',
  (select cancelled = 1 from admin.share_funnel where day = (now() at time zone 'Asia/Seoul')::date - 2));
select pg_temp.check('llm_cost_daily: 2 calls, 1 failed, failed cost counted',
  (select calls = 2 and failed = 1 and failed_cost_usd > 0 and p50_latency_ms between 4000 and 9000 from admin.llm_cost_daily));
select pg_temp.check('content_levels vs user level A2: B1 harder, A1 easier',
  (select harder = 1 from admin.content_levels where lang = 'es' and cefr_level = 'B1')
  and (select easier = 1 from admin.content_levels where lang = 'es' and cefr_level = 'A1'));
select pg_temp.check('users view: captures/expressions/cost per user',
  (select captures = 2 and expressions = 1 and cost_usd > 0 and languages like 'es:A2%' from admin.users
    where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.check('user_timeline mixes events and captures',
  (select count(*) from admin.user_timeline where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 11);
select pg_temp.check('sense_edits', (select n from admin.sense_edits where where_ = 'review') = 1);
select pg_temp.check('every admin view is readable by service_role',
  (select count(*) from pg_views where schemaname = 'admin') = 26);
select pg_temp.check('dev account (email) is excluded: listed in excluded_users, not in captures stats',
  (select reason = 'dev' from admin.excluded_users where user_id = 'dddddddd-0000-0000-0000-000000000004')
  and (select sum(total) from admin.capture_stats) = 3);
select pg_temp.check('admin.users still lists dev account, marked excluded',
  (select excluded = 'dev' and captures = 1 from admin.users where user_id = 'dddddddd-0000-0000-0000-000000000004'));
select pg_temp.check('llm cost is not filtered (real spend)',
  (select llm_cost_usd from admin.daily_overview where day = (now() at time zone 'Asia/Seoul')::date) = (select sum(cost_usd) from public.llm_calls));
select pg_temp.check('setting_changes excludes dev', (select n = 1 and users = 1 from admin.setting_changes where key = 'quiz_size'));
select pg_temp.check('saves_daily: 2 AI senses today',
  (select senses_ai = 2 and senses_user = 0 from admin.saves_daily where day = (now() at time zone 'Asia/Seoul')::date));
select pg_temp.check('capture_latency_daily p50 over all non-excluded captures',
  (select analyzed = 3 and p50_secs = 4.0 from admin.capture_latency_daily where day = (now() at time zone 'Asia/Seoul')::date));
select pg_temp.check('retention_cohort has quiz columns', (select q1 = 0 and q3 = 0 and q7 = 0 and users = 2 from admin.retention_cohort));
-- 나머지 view도 에러 없이 읽히는지
select count(*) from admin.retention_cohort;
select count(*) from admin.review_quality;
select count(*) from admin.quiz_stats;
select count(*) from admin.card_states;
select count(*) from admin.quiz_sessions_daily;
select count(*) from admin.notification_settings;
select count(*) from admin.top_expressions;
select count(*) from admin.level_changes;
reset role;

-- 관리자가 고른 사용자 제외 + 개발 계정 제외 끄기 (app_settings, 관리자 웹이 바꿈)
update public.app_settings set value = '["bbbbbbbb-0000-0000-0000-000000000002", "not-a-uuid"]' where key = 'stats_excluded_user_ids';
set local role service_role;
select pg_temp.check('manual exclusion: user b gone (invalid id ignored)',
  (select new_users = 1 and captures = 2 and dau = 1 from admin.daily_overview where day = (now() at time zone 'Asia/Seoul')::date)
  and (select excluded = 'manual' from admin.users where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'));
reset role;
update public.app_settings set value = 'false' where key = 'stats_exclude_dev';
set local role service_role;
select pg_temp.check('stats_exclude_dev=false: dev account counted again',
  (select new_users = 2 and captures = 3 from admin.daily_overview where day = (now() at time zone 'Asia/Seoul')::date)
  and (select excluded is null from admin.users where user_id = 'dddddddd-0000-0000-0000-000000000004'));
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.expect_fail('app cannot read admin.users', $q$select * from admin.users$q$);
select pg_temp.expect_fail('app cannot read admin.llm_cost_daily', $q$select * from admin.llm_cost_daily$q$);
select pg_temp.expect_fail('app cannot read admin.excluded_users', $q$select * from admin.excluded_users$q$);
select pg_temp.expect_fail('app cannot read admin.quiz_sessions_daily (recreated)', $q$select * from admin.quiz_sessions_daily$q$);
reset role;

-- 설정에서 이메일을 연결한 실제 사용자(app_metadata.email_linked)는 개발 계정으로 치지 않음 — 위 집계에 섞이지 않게 맨 끝에서
insert into auth.users (id, email, raw_app_meta_data) values
  ('eeeeeeee-0000-0000-0000-000000000005', 'linked@example.com', '{"provider":"email","email_linked":true}');
update public.app_settings set value = 'true' where key = 'stats_exclude_dev';
select pg_temp.check('email-linked real user is not excluded, dev account still is',
  not exists (select 1 from admin.excluded_users where user_id = 'eeeeeeee-0000-0000-0000-000000000005')
  and exists (select 1 from admin.excluded_users where user_id = 'dddddddd-0000-0000-0000-000000000004'));

-- 스모크 테스트의 익명 계정은 늘 빠진다. 표시가 없는 익명 사용자는 그대로
insert into auth.users (id, raw_user_meta_data) values
  ('55555555-0000-0000-0000-000000000006', '{"smoke":true}'), ('55555555-0000-0000-0000-000000000007', '{}');
update public.app_settings set value = 'false' where key = 'stats_exclude_dev';
select pg_temp.check('smoke test accounts are excluded even when dev accounts are not',
  (select string_agg(user_id::text || reason, ',') from admin.excluded_users where user_id::text like '55555555%')
    = '55555555-0000-0000-0000-000000000006smoke');

-- auth_email_taken: 서버(service_role)만 부른다. 앱은 다른 사람 이메일이 있는지 알아볼 수 없다
set local role service_role;
select pg_temp.check('auth_email_taken finds an existing email (case-insensitive)', public.auth_email_taken(' Linked@Example.com '));
select pg_temp.check('auth_email_taken: unknown email', not public.auth_email_taken('nobody@example.com'));
reset role;
set local role authenticated;
select pg_temp.expect_fail('app cannot call auth_email_taken', $q$select public.auth_email_taken('linked@example.com')$q$);
reset role;

\echo 'admin_views: all checks passed'
rollback;
