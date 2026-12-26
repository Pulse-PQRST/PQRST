-- 마이그레이션 v4 테스트. 실패하면 psql이 0이 아닌 코드로 끝나고, 전부 rollback한다.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v4.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;

create function pg_temp.expect_fail(label text, stmt text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok    %  (%)', label, sqlerrm;
    return;
  end;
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

insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'),
  ('bbbbbbbb-0000-0000-0000-000000000002');

-- ---------------- profiles: 새 칸·새 알림 설정 기본값 ----------------
select pg_temp.check('profiles.review_reminder default true',
  (select review_reminder from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.check('notification_settings v3 default (daily_count 2, quiet 23–08, streak_nudge)',
  (select notification_settings ->> 'daily_count' = '2'
      and notification_settings -> 'quiet' = '["23:00", "08:00"]'::jsonb
      and (notification_settings ->> 'streak_nudge')::boolean
     from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

-- 세션 날짜를 current_date(UTC)로 넣으므로 시간대도 UTC
update public.profiles set target_lang = 'es', timezone = 'UTC', quiz_size = 5, onboarded_at = now(),
  streak_days = 4, last_study_date = current_date - 1
 where id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- 표현 1개 · 뜻 3개 · 카드 3장: 2장은 기한 지남, 1장은 내일 (목표 quiz_size 5)
insert into public.expressions (id, user_id, lang, text) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'papel');
insert into public.senses (id, expression_id, user_id, meaning, created_by) values
  ('50000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '역할', 'ai'),
  ('50000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '종이', 'ai'),
  ('50000000-0000-0000-0000-000000000003', 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '서류', 'ai');
insert into public.cards (id, sense_id, user_id, due) values
  ('ca000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', now() - interval '1 hour'),
  ('ca000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', now() - interval '1 hour'),
  ('ca000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', now() + interval '1 day');
insert into public.quiz_items (sense_id, user_id, type, prompt) values
  ('50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'flashcard', '{"front":"papel","back":"역할"}'),
  ('50000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'flashcard', '{"front":"papel","back":"종이"}'),
  ('50000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'flashcard', '{"front":"papel","back":"서류"}');

-- ---------------- extra_quiz: 밀린 카드 다음에 기한 전 카드 ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.check('today_quiz: 2 due cards',
  jsonb_array_length(public.today_quiz(20)) = 2);
select pg_temp.check('extra_quiz: due cards first, the not-yet-due card last',
  jsonb_array_length(public.extra_quiz(20)) = 3
  and public.extra_quiz(20) -> 2 ->> 'card_id' = 'ca000000-0000-0000-0000-000000000003');
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.check('extra_quiz: other user sees nothing (RLS)', public.extra_quiz(20) = '[]'::jsonb);
reset role;

-- ---------------- senses: 앱이 뜻·팁·삭제만 고칠 수 있음 ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
update public.senses set tip = '내 팁' where id = '50000000-0000-0000-0000-000000000003';
update public.senses set deleted_at = now() where id = '50000000-0000-0000-0000-000000000003';
select pg_temp.expect_fail('senses.cefr_level not writable by app',
  $q$update public.senses set cefr_level = 'C2' where id = '50000000-0000-0000-0000-000000000001'$q$);
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
update public.senses set tip = 'hack' where id = '50000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.check('own sense: tip edited + soft-deleted',
  (select tip = '내 팁' and deleted_at is not null from public.senses where id = '50000000-0000-0000-0000-000000000003'));
select pg_temp.check('other user cannot edit (RLS)',
  (select tip is null from public.senses where id = '50000000-0000-0000-0000-000000000001'));
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.check('deleted sense leaves extra_quiz', jsonb_array_length(public.extra_quiz(20)) = 2);
reset role;

-- ---------------- complete_quiz_session: 오늘 목표(quiz_size 2)를 채워야 streak ----------------
insert into public.quiz_sessions (id, user_id, local_date) values
  ('5e000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', current_date),
  ('5e000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', current_date);
insert into public.review_logs (card_id, user_id, session_id, rating, judged_by) values
  ('ca000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-000000000001', 3, 'self');

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.complete_quiz_session('5e000000-0000-0000-0000-000000000001') as r1 \gset
reset role;
select pg_temp.check('1 of 5 solved, due cards left → goal not met, streak unchanged',
  (:'r1'::jsonb ->> 'goal_met')::boolean = false and (:'r1'::jsonb ->> 'solved_today')::int = 1
  and (select streak_days = 4 and last_study_date = current_date - 1 from public.profiles
        where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

-- 다음 세션에서 남은 카드를 네 번 채점 → 카드로는 한 장이라 합계 2. 남은 카드가 없어서 달성 → streak +1
insert into public.review_logs (card_id, user_id, session_id, rating, judged_by)
select 'ca000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-000000000002', 3, 'self'
  from generate_series(1, 4);
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.complete_quiz_session('5e000000-0000-0000-0000-000000000002') as r2 \gset
reset role;
select pg_temp.check('goal met across sessions → streak 5, last_study_date today',
  (:'r2'::jsonb ->> 'goal_met')::boolean and (:'r2'::jsonb ->> 'streak_days')::int = 5 and (:'r2'::jsonb ->> 'solved_today')::int = 2
  and (select last_study_date = current_date from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.check('quiz_completed event has goal fields',
  (select props ? 'goal_met' and props ? 'solved_today' from public.events
    where name = 'quiz_completed' order by id desc limit 1));

-- 오늘 푼 카드가 다시 기한이 돼도(틀린 카드) '남은 복습'으로 안 침
update public.profiles set quiz_size = 30 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.cards set due = now() + interval '1 day' where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.cards set due = now() - interval '1 minute' where id = 'ca000000-0000-0000-0000-000000000001';
insert into public.quiz_sessions (id, user_id, local_date) values
  ('5e000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', current_date);
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.complete_quiz_session('5e000000-0000-0000-0000-000000000004') as r4 \gset
reset role;
select pg_temp.check('card already solved today and due again does not block the goal',
  (:'r4'::jsonb ->> 'goal_met')::boolean);

-- captures.analysis_started_at: 기본값 now()
insert into public.captures (id, user_id, lang, source, raw_text, status) values
  ('c4000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'in_app_text', 'hola', 'analyzing');
select pg_temp.check('captures.analysis_started_at defaults to now()',
  (select analysis_started_at is not null from public.captures where id = 'c4000000-0000-0000-0000-000000000001'));

-- 기한 지난 카드가 더 없으면 목표 미만이어도 달성 (복습할 게 다 끝남)
update public.profiles set quiz_size = 30, streak_days = 1, last_study_date = current_date - 1
 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.cards set due = now() + interval '1 day' where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into public.quiz_sessions (id, user_id, local_date) values
  ('5e000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', current_date);
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.complete_quiz_session('5e000000-0000-0000-0000-000000000003') as r3 \gset
reset role;
select pg_temp.check('no due cards left → goal met even under quiz_size',
  (:'r3'::jsonb ->> 'goal_met')::boolean and (:'r3'::jsonb ->> 'streak_days')::int = 2);

-- 20261218140000_streak_needs_solve: 기한 카드가 없어도 그날 한 문제도 안 풀었으면(건너뛰기만) 미달
insert into public.quiz_sessions (id, user_id, local_date) values
  ('5e000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000001', current_date + 1);
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.complete_quiz_session('5e000000-0000-0000-0000-000000000005') as r5 \gset
reset role;
select pg_temp.check('no due cards but nothing solved that day → goal not met, streak unchanged',
  (:'r5'::jsonb ->> 'goal_met')::boolean = false and (:'r5'::jsonb ->> 'solved_today')::int = 0
  and (select streak_days = 2 and last_study_date = current_date from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

\o
\echo 'v4 ok'
rollback;
