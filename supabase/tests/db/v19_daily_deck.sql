-- 하루 덱 테스트 (20261227140000). 전부 rollback한다
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v19_daily_deck.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
update public.profiles set target_lang = 'en', timezone = 'UTC', quiz_size = 10;

-- 카드 n장. kind: r 밀린 복습, n 새 카드, f 기한 전 복습. 이름은 r1, n1처럼
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'UTC')::date $$;
create function pg_temp.id(p text, k text, n int) returns uuid language sql as $$ select md5(p || k || n)::uuid $$;
create function pg_temp.reset() returns void language sql as $$
  delete from public.quiz_sessions; delete from public.expressions;
  update public.profiles set streak_days = 3, last_study_date = pg_temp.today() - 1, quiz_size = 10, target_lang = 'en' $$;
create function pg_temp.add(k text, cnt int, p_lang text default 'en') returns void language plpgsql as $$
begin
  insert into public.expressions (id, user_id, lang, text)
  select pg_temp.id('e', k, i), 'aaaaaaaa-0000-0000-0000-000000000001', p_lang, k || i from generate_series(1, cnt) i;
  insert into public.senses (id, expression_id, user_id, meaning)
  select pg_temp.id('s', k, i), pg_temp.id('e', k, i), 'aaaaaaaa-0000-0000-0000-000000000001', k || i from generate_series(1, cnt) i;
  insert into public.cards (id, sense_id, user_id, state, stability, reps, due)
  select pg_temp.id('c', k, i), pg_temp.id('s', k, i), 'aaaaaaaa-0000-0000-0000-000000000001',
         case when k like 'n%' then 0 else 2 end, 3, 1,
         case when k like 'f%' then now() + i * interval '2 days' else now() - interval '10 days' + i * interval '1 minute' end
    from generate_series(1, cnt) i;
  insert into public.quiz_items (id, sense_id, user_id, type, prompt)
  select pg_temp.id('q', k, i), pg_temp.id('s', k, i), 'aaaaaaaa-0000-0000-0000-000000000001', 'flashcard', '{}' from generate_series(1, cnt) i;
end $$;
create function pg_temp.session(n int, p_mode text default 'today', d date default null) returns uuid language sql as $$
  insert into public.quiz_sessions (id, user_id, local_date, mode)
  values (md5('session' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', coalesce(d, pg_temp.today()), p_mode) returning id $$;
-- 채점 한 번. self면 플래시카드(1 오늘 다시, 3 쉬움), 아니면 빈칸(1 오답, 3 정답)
create function pg_temp.solve(s int, k text, n int, p_rating int, p_self boolean default true) returns void language sql as $$
  select public.apply_review('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object(
    'card_id', pg_temp.id('c', k, n), 'quiz_item_id', pg_temp.id('q', k, n), 'session_id', md5('session' || s)::uuid,
    'rating', p_rating, 'judged_by', case when p_self then 'self' else 'rule' end, 'is_correct', case when not p_self then p_rating > 1 end,
    'fsrs_log', (select jsonb_build_object('before', jsonb_build_object('state', state)) from public.cards where id = pg_temp.id('c', k, n)),
    -- 다시·오답은 10분 뒤, 맞히면 3일 뒤
    'card', jsonb_build_object('due', now() + case when p_rating = 1 then interval '10 minutes' else interval '3 days' end,
      'stability', 3, 'difficulty', 5, 'elapsed_days', 0, 'scheduled_days', 3, 'learning_steps', 0, 'reps', 2, 'lapses', 0,
      'state', case when p_rating = 1 then 1 else 2 end, 'last_review', now())));
  -- 한 트랜잭션의 now()는 모두 같아서 순서를 벌려 둔다
  update public.review_logs set created_at = clock_timestamp() where created_at = now() $$;
create function pg_temp.names(q jsonb) returns text language sql as $$
  select coalesce(string_agg(x ->> 'meaning', ' ' order by o), '') from jsonb_array_elements(q) with ordinality t(x, o) $$;
create function pg_temp.deck(p int default 50) returns text language sql as $$ select pg_temp.names(public.today_quiz(p, pg_temp.today())) $$;
create function pg_temp.extra(p int default 50) returns text language sql as $$ select pg_temp.names(public.extra_quiz(p, pg_temp.today())) $$;
create function pg_temp.st(k text) returns text language sql as $$ select public.today_status(pg_temp.today()) ->> k $$;
create function pg_temp.streak() returns int language sql as $$
  select case when last_study_date = pg_temp.today() then streak_days else 0 end from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001' $$;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);

-- 고르기 ------------------------------------------------------------------------
select pg_temp.reset(); select pg_temp.add('r', 30); select pg_temp.add('n', 30);
select pg_temp.check('복습 8 + 새 카드 2, 새 카드는 사이에', pg_temp.deck() = 'r1 r2 n1 r3 r4 r5 r6 n2 r7 r8');
select pg_temp.check('상태의 수와 덱이 같음', pg_temp.st('remaining') = '10' and pg_temp.st('fresh') = '2' and pg_temp.st('overdue') = '60');
select pg_temp.check('추가 학습은 새 카드 10%', (select count(*) = 2 from regexp_matches(pg_temp.extra(20), 'n\d+', 'g')) and pg_temp.extra(20) like 'r1 r2 %');
select pg_temp.check('추가 학습에도 새 카드는 적어도 하나', (select count(*) = 1 from regexp_matches(pg_temp.extra(5), 'n\d+', 'g')));
select pg_temp.reset(); select pg_temp.add('n', 30);
select pg_temp.check('복습이 없으면 새 카드로 채움', pg_temp.st('remaining') = '10' and pg_temp.st('fresh') = '10');
select pg_temp.reset(); select pg_temp.add('r', 30);
select pg_temp.check('새 카드가 없으면 복습으로 채움', pg_temp.st('remaining') = '10' and pg_temp.st('fresh') = '0');
select pg_temp.reset(); select pg_temp.add('r', 2); select pg_temp.add('f', 10); select pg_temp.add('n', 30);
select pg_temp.check('추가 학습: 밀린 카드 다음 기한 전 카드, 새 카드는 그 뒤에 채움',
  pg_temp.extra(10) = 'r1 r2 f1 f2 f3 n1 f4 f5 f6 f7' and (select count(*) = 8 from regexp_matches(pg_temp.extra(20), 'n\d+', 'g')));
select pg_temp.check('기한 전 카드는 하루 덱에 없음', pg_temp.deck() !~ 'f');

-- 나갔다 들어오기 --------------------------------------------------------------------
select pg_temp.reset(); select pg_temp.add('r', 30); select pg_temp.add('n', 30); select pg_temp.session(1);
select pg_temp.solve(1, 'r', i, 3) from generate_series(1, 5) i; select pg_temp.solve(1, 'n', 1, 3);
select pg_temp.check('6문제 풀면 4문제 남고, 새 카드는 하루 몫(2)에서 이어짐', pg_temp.deck() ~ '^r6 r7 n2 r8$|^r6 n2 r7 r8$' and pg_temp.st('remaining') = '4');
select pg_temp.check('아직 연속학습은 그대로', pg_temp.streak() = 0);
select pg_temp.solve(1, 'r', i, 3) from generate_series(6, 9) i;
select pg_temp.check('10번째를 푸는 순간 달성 (세션을 끝내지 않아도)', pg_temp.streak() = 4 and pg_temp.st('goal_met') = 'true' and pg_temp.st('remaining') = '0');
select pg_temp.check('목표를 채우면 하루 덱은 비고 추가 학습이 있음', pg_temp.deck() = '' and pg_temp.st('extra') = 'true');
select pg_temp.solve(1, 'r', 10, 3);
select pg_temp.check('더 풀어도 하루에 한 번만', pg_temp.streak() = 4);

-- 오늘 다시 ------------------------------------------------------------------------
select pg_temp.reset(); select pg_temp.add('r', 30); select pg_temp.session(1);
select pg_temp.solve(1, 'r', i, 3) from generate_series(1, 8) i; select pg_temp.solve(1, 'r', i, 1) from generate_series(9, 10) i;
select pg_temp.solve(1, 'r', 9, 1) from generate_series(1, 5);
select pg_temp.check('오늘 다시로 미룬 것은 푼 것이 아님', pg_temp.st('done') = '8' and pg_temp.streak() = 0);
select pg_temp.check('미룬 카드가 먼저 다시 나옴', pg_temp.deck() in ('r9 r10', 'r10 r9'));
select pg_temp.solve(1, 'r', i, 3) from generate_series(9, 10) i;
select pg_temp.check('미룬 카드까지 끝내면 달성', pg_temp.streak() = 4);

-- 틀린 빈칸 -------------------------------------------------------------------------
select pg_temp.reset(); select pg_temp.add('r', 3); select pg_temp.add('f', 3); select pg_temp.session(1);
select pg_temp.solve(1, 'r', 1, 1, false); select pg_temp.solve(1, 'r', 2, 3, false);
select pg_temp.check('틀린 빈칸도 끝낸 것. 덱에 다시 안 나옴', pg_temp.deck() = 'r3' and pg_temp.st('remaining') = '1');
select pg_temp.check('MCP 복습도 끝낸 카드를 뺌', pg_temp.names(public.review_due() -> 'items') = 'r3');
select pg_temp.solve(1, 'r', 3, 3, false);
select pg_temp.check('목표보다 카드가 적은 날은 다 풀면 달성', pg_temp.streak() = 4 and pg_temp.st('done') = '3');
select pg_temp.check('추가 학습: 오늘 틀린 카드 먼저, 맞힌 카드는 없음', pg_temp.extra() = 'r1 f1 f2 f3');
select pg_temp.session(2, 'extra'); select pg_temp.solve(2, 'r', 1, 3, false);
select pg_temp.check('다시 맞히면 추가 학습에서도 빠짐', pg_temp.extra() = 'f1 f2 f3');
select pg_temp.add('nn', 3);
select pg_temp.check('달성한 뒤 저장한 단어는 덱에 나오고 달성은 그대로', pg_temp.st('remaining') = '3' and pg_temp.st('goal_met') = 'true');

-- 풀 카드가 없는 날 -------------------------------------------------------------------
select pg_temp.reset(); select pg_temp.add('f', 5); select pg_temp.session(1, 'extra');
select pg_temp.check('풀 카드가 없으면 아직 달성이 아님', pg_temp.st('remaining') = '0' and pg_temp.st('goal_met') = 'false' and pg_temp.st('extra') = 'true');
select pg_temp.solve(1, 'f', 1, 1);
select pg_temp.check('추가 학습의 오늘 다시는 하루 덱을 늘리지 않음', pg_temp.deck() = '' and pg_temp.streak() = 0);
select pg_temp.solve(1, 'f', 2, 3);
select pg_temp.check('추가 학습 한 문제로 달성', pg_temp.streak() = 4);

-- 언어 두 개 ------------------------------------------------------------------------
select pg_temp.reset(); select pg_temp.add('r', 20); select pg_temp.add('rj', 20, 'ja'); select pg_temp.session(1);
select pg_temp.solve(1, 'r', i, 3) from generate_series(1, 6) i;
update public.profiles set target_lang = 'ja';
select pg_temp.check('목표는 언어를 합쳐서 하나', pg_temp.st('remaining') = '4' and pg_temp.deck() = 'rj1 rj2 rj3 rj4');

-- 자정을 넘긴 세션 ---------------------------------------------------------------------
select pg_temp.reset(); update public.profiles set last_study_date = pg_temp.today() - 2;
select pg_temp.add('r', 1); select pg_temp.add('t', 1);
update public.cards set due = public.local_day_end('UTC', pg_temp.today() - 1) + interval '1 minute' where id = pg_temp.id('c', 't', 1);
select pg_temp.session(1, 'today', pg_temp.today() - 1); select pg_temp.solve(1, 'r', 1, 3);
select pg_temp.check('어제 시작한 세션은 어제 풀 카드만 보고 달성',
  (select last_study_date = pg_temp.today() - 1 and streak_days = 4 from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.check('오늘 덱은 따로', pg_temp.deck() = 't1');

-- 문제가 없는 카드, 남의 카드, 권한 ---------------------------------------------------------
select pg_temp.reset(); select pg_temp.add('r', 2); select pg_temp.session(1);
delete from public.quiz_items where id = pg_temp.id('q', 'r', 2);
select pg_temp.solve(1, 'r', 1, 3);
select pg_temp.check('낼 문제가 없는 카드가 달성을 막지 않음', pg_temp.streak() = 4);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true);
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
select pg_temp.check('다른 사람의 카드는 안 보임', (select count(*) = 0 from public.study_cards('aaaaaaaa-0000-0000-0000-000000000001', null, null)));
select pg_temp.check('자기 상태는 열림', public.today_status() ->> 'remaining' = '0');
insert into public.quiz_sessions (local_date, mode) values (pg_temp.today(), 'extra');
do $$ begin
  perform public.mark_study_day('bbbbbbbb-0000-0000-0000-000000000002', current_date);
  raise exception 'FAIL  앱이 연속학습을 직접 갱신함';
exception when insufficient_privilege then null; end $$;
reset role;
select pg_temp.check('엉뚱한 날짜는 서버의 오늘로', public.study_date('UTC', '2999-01-01') = pg_temp.today() and public.study_date('Nowhere/Bad', null) is not null);

\o
select 'v19_daily_deck: all checks passed' as result;
-- ---------------- 기기 날짜가 틀린 세션 ----------------
select pg_temp.reset(); update public.profiles set last_study_date = pg_temp.today() - 5, streak_days = 9;
select pg_temp.add('r', 1); select pg_temp.session(90, 'today', pg_temp.today() - 4); select pg_temp.solve(90, 'r', 1, 3);
select pg_temp.check('나흘 전 날짜로는 연속학습이 늘지 않음',
  (select streak_days = 9 and last_study_date = pg_temp.today() - 5 from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));
set local role authenticated;
insert into public.quiz_sessions (id, local_date) values (md5('session91')::uuid, pg_temp.today() - 4), (md5('session92')::uuid, pg_temp.today() - 1),
  (md5('session93')::uuid, '5874897-12-31');
reset role;
select pg_temp.check('앱이 만든 세션의 날짜는 하루까지만 다를 수 있음',
  (select array_agg(local_date order by id = md5('session92')::uuid) from public.quiz_sessions where id in (md5('session91')::uuid, md5('session92')::uuid, md5('session93')::uuid))
  = array[pg_temp.today(), pg_temp.today(), pg_temp.today() - 1]);

rollback;
