-- AI 한도, 크기 제한, 쓰기 권한 테스트 (20261227130000). 전부 rollback한다
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v18_ai_limit_security.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;
create function pg_temp.refused(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when check_violation or insufficient_privilege then
  return true;
end $$;

insert into auth.users (id, raw_app_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '{}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '{"role":"dev"}'),
  ('cccccccc-0000-0000-0000-000000000003', '{"role":"admin"}');
update auth.users set raw_user_meta_data = '{"role":"admin"}' where id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- AI 한도 ----------------------------------------------------------------------
-- 100만 출력 토큰 = $0.5 → 10만 토큰 = $0.05
delete from public.llm_calls; delete from public.llm_holds;
create function pg_temp.reserve(u uuid, tokens integer) returns text language sql as $$
  select coalesce(public.llm_reserve(u, 'claude-haiku-5-5', 0, tokens) ->> 'blocked', 'ok') $$;

select pg_temp.check('한도까지 네 번 잡힘', (select bool_and(pg_temp.reserve('aaaaaaaa-0000-0000-0000-000000000001', 100000) = 'ok') from generate_series(1, 4)));
select pg_temp.check('끝나지 않은 호출도 세서 다섯 번째는 거절', pg_temp.reserve('aaaaaaaa-0000-0000-0000-000000000001', 100000) = 'user');
select pg_temp.check('user_metadata의 role로는 면제되지 않음', not public.llm_limit_exempt('aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.check('dev는 한 사람 한도 없음', (select bool_and(pg_temp.reserve('bbbbbbbb-0000-0000-0000-000000000002', 100000) = 'ok') from generate_series(1, 6)));
select pg_temp.check('admin도 한 사람 한도 없음', (select bool_and(pg_temp.reserve('cccccccc-0000-0000-0000-000000000003', 100000) = 'ok') from generate_series(1, 6)));
select pg_temp.check('전체 상한($1)은 dev에게도 적용', (select bool_or(pg_temp.reserve('bbbbbbbb-0000-0000-0000-000000000002', 100000) = 'total') from generate_series(1, 5)));
select pg_temp.check('잡은 금액 합이 전체 상한을 넘지 않음', (select sum(amount_usd) <= 1 from public.llm_holds));

update public.llm_holds set created_at = now() - interval '6 minutes';
select pg_temp.check('5분 지난 것은 풀림', pg_temp.reserve('aaaaaaaa-0000-0000-0000-000000000001', 100000) = 'ok');
delete from public.llm_holds;
insert into public.llm_calls (user_id, fn, model, output_tokens, ok) values ('aaaaaaaa-0000-0000-0000-000000000001', 'analyze', 'claude-haiku-5-5', 398000, true);
select pg_temp.check('이미 쓴 돈도 셈', pg_temp.reserve('aaaaaaaa-0000-0000-0000-000000000001', 16000) = 'user');
update public.llm_calls set created_at = now() - interval '25 hours';
select pg_temp.check('다음 날 다시 됨', pg_temp.reserve('aaaaaaaa-0000-0000-0000-000000000001', 16000) = 'ok');
update public.app_settings set value = 'null' where key in ('llm_user_daily_budget_usd', 'llm_daily_budget_usd');
select pg_temp.check('null이면 상한 없음', pg_temp.reserve('aaaaaaaa-0000-0000-0000-000000000001', 9000000) = 'ok');
update public.app_settings set value = '0' where key = 'llm_daily_budget_usd';
select pg_temp.check('0이면 모두 막음', pg_temp.reserve(null, 0) = 'total');

-- 앱 권한과 크기 -----------------------------------------------------------------
insert into public.expressions (id, user_id, lang, text, kind)
  values ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'cat', 'word');
insert into public.senses (id, expression_id, user_id, meaning)
  values ('50000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '고양이');

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
set local role authenticated;

update public.profiles set target_lang = 'en', auto_save = true, quiz_size = 10, hide_easy = false, timezone = 'Asia/Seoul',
  onboarded_at = now(), review_reminder = false, ai_consent_at = now(),
  notification_settings = '{"enabled":true,"skipped":false,"daily_count":2,"quiet":["23:00","08:00"],"streak_nudge":true}'
 where id = auth.uid();
select pg_temp.check('앱이 쓰는 칸은 그대로 바뀜', (select quiz_size = 10 and target_lang = 'en' from public.profiles));
select pg_temp.check('가입 시각은 못 바꿈', pg_temp.refused($q$update public.profiles set created_at = '-infinity'$q$));
select pg_temp.check('streak은 못 바꿈', pg_temp.refused($q$update public.profiles set streak_days = 999$q$));
select pg_temp.check('마지막 학습일은 못 바꿈', pg_temp.refused($q$update public.profiles set last_study_date = current_date$q$));
select pg_temp.check('모르는 모국어', pg_temp.refused($q$update public.profiles set native_lang = repeat('x', 1000000)$q$));
select pg_temp.check('긴 시간대', pg_temp.refused($q$update public.profiles set timezone = repeat('x', 1000)$q$));
select pg_temp.check('큰 알림 설정', pg_temp.refused($q$update public.profiles set notification_settings = jsonb_build_object('a', repeat('x', 5000))$q$));
update public.senses set meaning = '고양이, 냥이', tip = '팁' where id = '50000000-0000-0000-0000-000000000001';
select pg_temp.check('긴 뜻', pg_temp.refused($q$update public.senses set meaning = repeat('가', 1001)$q$));
select pg_temp.check('긴 팁', pg_temp.refused($q$update public.senses set tip = repeat('가', 2001)$q$));
insert into public.events (name, props, client_ts) values ('app_opened', '{"platform":"ios"}', now());
select pg_temp.check('큰 이벤트', pg_temp.refused($q$insert into public.events (name, props) values ('x', jsonb_build_object('a', repeat('x', 9000)))$q$));
select pg_temp.check('긴 이벤트 이름', pg_temp.refused($q$insert into public.events (name) values (repeat('x', 65))$q$));
select pg_temp.check('이벤트 기록 시각은 못 정함', pg_temp.refused($q$insert into public.events (name, created_at) values ('x', '2000-01-01')$q$));
insert into public.events (name, props) values
  ('share_selection', jsonb_build_object('sentences_selected', repeat('9', 5000), 'sentences_total', '4'));
select pg_temp.check('AI 한도 함수는 앱이 못 부름', pg_temp.refused($q$select public.llm_reserve(null, 'x', 0, 0)$q$));
select pg_temp.check('잡아 둔 금액 표는 앱이 못 봄', pg_temp.refused($q$select * from public.llm_holds$q$));
reset role;

-- 관리자 view --------------------------------------------------------------------
update public.profiles set created_at = '-infinity' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into public.quiz_sessions (user_id, local_date, completed_at) select id, '5874897-12-31', now() from public.profiles;
do $$
declare v text; n bigint;
begin
  for v in select viewname from pg_views where schemaname = 'admin' loop
    begin
      execute format('select count(*) from (select t::text from admin.%I t) x', v) into n;
    exception when others then
      raise exception 'FAIL  admin.% : %', v, sqlerrm;
    end;
  end loop;
end $$;
select pg_temp.check('이상한 값이 있어도 관리자 view가 모두 열림', true);

-- 설치 로그 하루 상한 ---------------------------------------------------------------
delete from public.install_events;
insert into public.install_events (install_id, name) select gen_random_uuid(), 'install_opened' from generate_series(1, 19999);
select public.log_install_events(gen_random_uuid(), '[{"name":"install_opened"},{"name":"onboarding_view"},{"name":"onboarding_done"}]');
select public.log_install_events(gen_random_uuid(), '[{"name":"install_opened"}]');
select pg_temp.check('설치 번호를 바꿔도 하루 20,000행까지', (select count(*) = 20000 from public.install_events));

rollback;
