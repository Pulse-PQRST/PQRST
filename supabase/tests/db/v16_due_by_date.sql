-- 날짜 기준 복습(local_day_end), 채점 요청 번호(request_id), 날짜가 뒤로 간 streak 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v16_due_by_date.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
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
grant execute on all functions in schema pg_temp to authenticated, service_role;

select pg_temp.check('day end follows the time zone',
  public.local_day_end('Asia/Seoul', date '2026-12-27') = timestamptz '2026-12-28 00:00+09'
  and public.local_day_end('America/New_York', date '2026-12-27') = timestamptz '2026-12-28 00:00-05');
select pg_temp.check('today ends within a day (now)',
  public.local_day_end('UTC') > now() and public.local_day_end('UTC') <= now() + interval '1 day');
select pg_temp.check('unknown or missing time zone falls back to Seoul',
  public.local_day_end('Nowhere/Bad', date '2026-12-27') = timestamptz '2026-12-28 00:00+09'
  and public.local_day_end(null, date '2026-12-27') = timestamptz '2026-12-28 00:00+09');

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001');
update public.profiles set target_lang = 'en', timezone = 'UTC' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into public.expressions (id, user_id, lang, text) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'give up');
insert into public.senses (id, expression_id, user_id, meaning)
select ('50000000-0000-0000-0000-00000000000' || n)::uuid, 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', m
  from (values (1, 'review-today'), (2, 'review-tomorrow'), (3, 'new-today'), (4, 'learning-later'), (5, 'relearning-now'), (6, 'new-tomorrow')) t(n, m);
-- 오늘이 끝나기 직전과 막 지난 시각으로
insert into public.cards (id, sense_id, user_id, state, stability, reps, due)
select ('c0000000-0000-0000-0000-00000000000' || n)::uuid, ('50000000-0000-0000-0000-00000000000' || n)::uuid,
       'aaaaaaaa-0000-0000-0000-000000000001', st, 3, 1, d
  from (values (1, 2, public.local_day_end('UTC') - interval '1 microsecond'), (2, 2, public.local_day_end('UTC')),
               (3, 0, public.local_day_end('UTC') - interval '1 microsecond'), (4, 1, now() + interval '1 microsecond'),
               (5, 3, now() - interval '1 minute'), (6, 0, public.local_day_end('UTC'))) t(n, st, d);
insert into public.quiz_items (id, sense_id, user_id, type, prompt)
select ('90000000-0000-0000-0000-00000000000' || n)::uuid, ('50000000-0000-0000-0000-00000000000' || n)::uuid,
       'aaaaaaaa-0000-0000-0000-000000000001', 'flashcard', '{}' from generate_series(1, 6) n;

create function pg_temp.names(q jsonb) returns text language sql as $$
  select string_agg(x ->> 'meaning', ',' order by x ->> 'meaning') from jsonb_array_elements(q) x $$;
grant execute on function pg_temp.names(jsonb) to authenticated;

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.check('today_quiz: every card due today, by date',
  pg_temp.names(public.today_quiz(50)) = 'learning-later,new-today,relearning-now,review-today');
select pg_temp.check('extra_quiz: due cards and the cards not due yet',
  pg_temp.names(public.extra_quiz(50)) = 'learning-later,new-today,new-tomorrow,relearning-now,review-today,review-tomorrow');
select pg_temp.check('review_due: same cards as today_quiz',
  pg_temp.names(public.review_due() -> 'items') = 'learning-later,new-today,relearning-now,review-today' and (public.review_due() ->> 'due_total')::int = 4);
reset role;
update public.profiles set timezone = 'Nowhere/Bad' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
set local role authenticated;
select pg_temp.check('a broken time zone does not break the quiz', jsonb_array_length(public.today_quiz(50)) >= 1);
reset role;
update public.profiles set timezone = 'UTC' where id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- ---------------- 요청 번호 ----------------
set local role authenticated;
insert into public.quiz_sessions (id, local_date) values ('5e550000-0000-0000-0000-000000000001', (now() at time zone 'UTC')::date);
reset role;
create function pg_temp.review(p_n int, p_request uuid, p_log uuid, p_rating int) returns uuid language sql as $$
  select public.apply_review('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object(
    'card_id', 'c0000000-0000-0000-0000-00000000000' || p_n, 'quiz_item_id', '90000000-0000-0000-0000-00000000000' || p_n,
    'session_id', '5e550000-0000-0000-0000-000000000001', 'rating', p_rating, 'judged_by', 'self', 'fsrs_log', '{}'::jsonb,
    'request_id', p_request, 'log_id', p_log, 'result', jsonb_build_object('rating', p_rating),
    'card', jsonb_build_object('due', now() + interval '3 days', 'stability', 3, 'difficulty', 5, 'elapsed_days', 0, 'scheduled_days', 3,
                               'learning_steps', 0, 'reps', 1 + p_rating, 'lapses', 0, 'state', 2, 'last_review', now()))) $$;
select pg_temp.check('first request is recorded under the given log id',
  pg_temp.review(1, '11111111-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 3) = '22222222-0000-0000-0000-000000000001');
select pg_temp.check('the same request again returns the first log',
  pg_temp.review(1, '11111111-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000002', 1) = '22222222-0000-0000-0000-000000000001');
select pg_temp.check('and changes nothing',
  (select count(*) = 1 and bool_and((result ->> 'rating')::int = 3) from public.review_logs)
  and (select reps = 4 from public.cards where id = 'c0000000-0000-0000-0000-000000000001')
  and (select seen_count = 1 from public.quiz_sessions));
select pg_temp.review(1, '11111111-0000-0000-0000-000000000002', null, 3);
select pg_temp.review(1, null, null, 3);
select pg_temp.review(1, null, null, 3);
select pg_temp.check('a new number, or none (old app), is recorded each time', (select count(*) = 4 from public.review_logs));

-- ---------------- 목표와 streak ----------------
-- 오늘 카드 4장 중 1장만 풀었다
set local role authenticated;
select pg_temp.check('goal: a review card due later today still counts as left',
  (public.complete_quiz_session('5e550000-0000-0000-0000-000000000001') ->> 'goal_met')::boolean = false);
reset role;
select pg_temp.review(3, null, null, 3);
select pg_temp.review(5, null, null, 3);
select pg_temp.review(4, null, null, 3);
update public.profiles set streak_days = 7, last_study_date = (now() at time zone 'UTC')::date + 1 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
set local role authenticated;
select public.complete_quiz_session('5e550000-0000-0000-0000-000000000001') as done \gset
reset role;
select pg_temp.check('streak: a date that went back keeps the streak and the last study date',
  (:'done'::jsonb ->> 'goal_met')::boolean and (:'done'::jsonb ->> 'streak_days')::int = 7
  and (select last_study_date = (now() at time zone 'UTC')::date + 1 from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

\o
select 'v16_due_by_date: all checks passed' as result;
rollback;
