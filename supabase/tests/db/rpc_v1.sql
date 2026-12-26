-- RPC v1 동작 테스트 (apply_confirm · apply_review · today_quiz · complete_quiz_session · add_sense)
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/rpc_v1.sql      — 전부 rollback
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
update public.profiles set target_lang = 'es', level = 'B1';

-- captures + candidates (Edge Function이 service role로 만든다고 가정)
insert into public.captures (id, user_id, lang, source, raw_text, source_app, status) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'share_text', 'Ayer me quedé en blanco en el examen.', 'Safari', 'done'),
  ('c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'share_text', 'La hoja quedó en blanco.', null, 'done'),
  ('c0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'in_app_text', 'Me quedé en blanco otra vez.', null, 'done'),
  ('c0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'es', 'share_text', 'Me quedé en blanco.', null, 'done');
insert into public.candidates (id, capture_id, user_id, position, expression, base_form, senses, recommended) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 'quedé en blanco', 'quedarse en blanco', '[{"meaning":"머리가 하얘지다","in_context":true,"matched_sense_id":null}]', true),
  ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 'examen', null, '[{"meaning":"시험","in_context":true,"matched_sense_id":null}]', false);

-- ---------------- 권한 ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.expect_fail('authenticated cannot call apply_confirm',
  $q$select public.apply_confirm('aaaaaaaa-0000-0000-0000-000000000001', '{}'::jsonb)$q$);
select pg_temp.expect_fail('authenticated cannot call apply_review',
  $q$select public.apply_review('aaaaaaaa-0000-0000-0000-000000000001', '{}'::jsonb)$q$);
reset role;

-- ---------------- apply_confirm: 새 표현 ----------------
set local role service_role;
select public.apply_confirm('aaaaaaaa-0000-0000-0000-000000000001', $j${
  "capture_id": "c0000000-0000-0000-0000-000000000001", "lang": "es", "source": "share_text", "source_app": "Safari",
  "mark_reviewed": true, "discard_others": true,
  "items": [{
    "candidate_id": "d0000000-0000-0000-0000-000000000001", "expression": "quedé en blanco", "base_form": "quedarse en blanco",
    "sentence": "Ayer me quedé en blanco en el examen.", "edited": true, "manual": false,
    "senses": [{ "matched_sense_id": null, "meaning": "머리가 하얘지다", "pos": "phrase", "cefr_level": "B1", "article": null, "resave": null,
      "quiz_items": [
        {"type":"flashcard","prompt":{"front":"quedarse en blanco","back":"머리가 하얘지다"},"accepted_answers":[],"model_answer":null,"uses_context":false},
        {"type":"cloze_saved","prompt":{"sentence":"Ayer me ___ en el examen."},"accepted_answers":["quedé en blanco"],"model_answer":"quedé en blanco","uses_context":true},
        {"type":"cloze_ai","prompt":{"sentence":"Me ___."},"accepted_answers":["quedé en blanco"],"model_answer":"quedé en blanco","uses_context":false}
      ] }]
  }]
}$j$::jsonb) as r1 \gset
reset role;

select pg_temp.check('confirm: outcome new', (:'r1'::jsonb -> 'items' -> 0 ->> 'outcome') = 'new');
select pg_temp.check('confirm: 1 expression · 1 sense · 1 context · 1 card · 3 quiz items',
  (select count(*) from expressions) = 1 and (select count(*) from senses) = 1 and (select count(*) from contexts) = 1
  and (select count(*) from cards) = 1 and (select count(*) from quiz_items) = 3);
select pg_temp.check('confirm: norm_key from base form', (select norm_key from expressions) = 'quedarse en blanco');
select pg_temp.check('confirm: cloze_saved linked to the context, AI item not',
  (select context_id is not null from quiz_items where type = 'cloze_saved')
  and (select context_id is null from quiz_items where type = 'cloze_ai'));
select pg_temp.check('confirm: candidate saved+edited, other discarded, capture reviewed',
  (select state = 'saved' and edited from candidates where id = 'd0000000-0000-0000-0000-000000000001')
  and (select state = 'discarded' from candidates where id = 'd0000000-0000-0000-0000-000000000002')
  and (select reviewed_at is not null from captures where id = 'c0000000-0000-0000-0000-000000000001'));
select pg_temp.check('confirm: review_confirmed event with edited=1',
  (select (props ->> 'edited')::int = 1 and (props ->> 'auto')::boolean = false from events where name = 'review_confirmed'));

-- ---------------- 같은 표현, 새 뜻 ----------------
set local role service_role;
select public.apply_confirm('aaaaaaaa-0000-0000-0000-000000000001', $j${
  "capture_id": "c0000000-0000-0000-0000-000000000002", "lang": "es", "source": "share_text", "source_app": null,
  "mark_reviewed": false,
  "items": [{ "candidate_id": null, "expression": "Quedarse  en blanco", "base_form": null, "sentence": "La hoja quedó en blanco.",
    "edited": false, "manual": true,
    "senses": [{ "matched_sense_id": null, "meaning": "백지로 남다", "resave": null,
      "quiz_items": [{"type":"flashcard","prompt":{},"accepted_answers":[],"model_answer":null,"uses_context":false}] }] }]
}$j$::jsonb) as r2 \gset
reset role;
select pg_temp.check('new sense: outcome new_sense, same expression',
  (:'r2'::jsonb -> 'items' -> 0 ->> 'outcome') = 'new_sense' and (select count(*) from expressions) = 1
  and (select count(*) from senses) = 2 and (select count(*) from cards) = 2);
select pg_temp.check('manual sense created_by user', (select created_by from senses where meaning = '백지로 남다') = 'user');

-- ---------------- 같은 뜻 다시 저장 (Again) ----------------
select id as sense1 from senses where meaning = '머리가 하얘지다' \gset
select id as card1 from cards where sense_id = :'sense1' \gset
set local role service_role;
select public.apply_confirm('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object(
  'capture_id', 'c0000000-0000-0000-0000-000000000003', 'lang', 'es', 'source', 'in_app_text', 'mark_reviewed', true,
  'items', jsonb_build_array(jsonb_build_object(
    'candidate_id', null, 'expression', 'quedé en blanco', 'sentence', 'Me quedé en blanco otra vez.', 'manual', false,
    'senses', jsonb_build_array(jsonb_build_object(
      'matched_sense_id', :'sense1', 'meaning', '머리가 하얘지다', 'quiz_items', '[]'::jsonb,
      'resave', jsonb_build_object('card_id', :'card1',
        'card', jsonb_build_object('due', now() + interval '10 minutes', 'stability', 0.4, 'difficulty', 7.1, 'elapsed_days', 0,
                                   'scheduled_days', 0, 'learning_steps', 0, 'reps', 1, 'lapses', 0, 'state', 1, 'last_review', now()),
        'log', jsonb_build_object('rating', 1))))))
)) as r3 \gset
reset role;
select pg_temp.check('resave: outcome resaved, no new sense, context +1 (N번 저장함 = 3)',
  (:'r3'::jsonb -> 'items' -> 0 ->> 'outcome') = 'resaved' and (select count(*) from senses) = 2
  and (select count(*) from contexts) = 3);
select pg_temp.check('resave: card updated from payload + review_log resave',
  (select state = 1 and reps = 1 and due > now() from cards where id = :'card1')
  and (select count(*) = 1 from review_logs where judged_by = 'resave' and rating = 1 and card_id = :'card1'));
select pg_temp.check('resave: resave_detected event', exists (select 1 from events where name = 'resave_detected'));

-- ---------------- 다른 사용자 ----------------
set local role service_role;
select pg_temp.expect_fail('user B cannot confirm user A''s capture',
  $q$select public.apply_confirm('bbbbbbbb-0000-0000-0000-000000000002', '{"capture_id":"c0000000-0000-0000-0000-000000000001","lang":"es","source":"share_text","items":[]}'::jsonb)$q$);
select public.apply_confirm('bbbbbbbb-0000-0000-0000-000000000002', jsonb_build_object(
  'capture_id', 'c0000000-0000-0000-0000-00000000000b', 'lang', 'es', 'source', 'share_text',
  'items', jsonb_build_array(jsonb_build_object('expression', 'quedarse en blanco', 'sentence', 'Me quedé en blanco.',
    'senses', jsonb_build_array(jsonb_build_object('matched_sense_id', :'sense1', 'meaning', '머리가 하얘지다', 'quiz_items', '[]'::jsonb)))))
) as rb \gset
reset role;
select pg_temp.check('user B matching A''s sense id → new for B, A untouched',
  (:'rb'::jsonb -> 'items' -> 0 ->> 'outcome') = 'new'
  and (select count(*) from senses where user_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 1
  and (select count(*) from contexts where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 3);

-- ---------------- today_quiz ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.today_quiz(20) as q \gset
select pg_temp.check('today_quiz: new card and the card resaved today, flashcard for New',
  jsonb_array_length(:'q'::jsonb) = 2 and exists (
    select 1 from jsonb_array_elements(:'q'::jsonb) x
     where x ->> 'type' = 'flashcard' and x ->> 'meaning' = '백지로 남다' and x ->> 'expression' = 'quedarse en blanco'));
reset role;
update cards set due = now() - interval '1 minute' where id = :'card1';
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.today_quiz(20) as q2 \gset
select pg_temp.check('today_quiz: Learning card → cloze_saved first',
  (select bool_or(x ->> 'type' = 'cloze_saved') from jsonb_array_elements(:'q2'::jsonb) x));
select pg_temp.check('quiz_type_rank: familiar Review card alternates to compose_ai / cloze_ai',
  public.quiz_type_rank(2::smallint, 3, 'compose_ai', true) = 0 and public.quiz_type_rank(2::smallint, 4, 'cloze_ai', true) = 0);
select pg_temp.check('quiz_type_rank: Review card not familiar yet stays on saved sentences',
  public.quiz_type_rank(2::smallint, 3, 'cloze_saved', false) = 0 and public.quiz_type_rank(2::smallint, 4, 'compose_saved', false) = 0);

-- 세션 시작 (앱이 직접 insert)
-- 날짜는 서버의 오늘과 하루까지만 다를 수 있다: d1 어제, d2 오늘, d3 내일
select d - 1 as d1, d as d2, d + 1 as d3 from (select public.study_date(timezone, null) as d from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') t \gset
insert into quiz_sessions (id, local_date) values ('5e550000-0000-0000-0000-000000000001', :'d1');
reset role;

-- ---------------- apply_review ----------------
select id as qi_ai from quiz_items where type = 'cloze_ai' and sense_id = :'sense1' \gset
set local role service_role;
select public.apply_review('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object(
  'card_id', :'card1', 'quiz_item_id', :'qi_ai', 'session_id', '5e550000-0000-0000-0000-000000000001',
  'rating', 3, 'is_correct', true, 'judged_by', 'rule', 'answer_text', 'quede en blanco', 'latency_ms', 4200,
  'card', jsonb_build_object('due', now() + interval '2 days', 'stability', 2.3, 'difficulty', 6.0, 'elapsed_days', 0,
                             'scheduled_days', 2, 'learning_steps', 0, 'reps', 2, 'lapses', 0, 'state', 2, 'last_review', now()),
  'fsrs_log', '{"rating":3}'::jsonb)) as log1 \gset
select pg_temp.expect_fail('apply_review: quiz item of another card refused',
  format($q$select public.apply_review('bbbbbbbb-0000-0000-0000-000000000002', jsonb_build_object('card_id', %L, 'quiz_item_id', %L, 'rating', 3, 'judged_by', 'rule', 'card', '{}'::jsonb))$q$, :'card1', :'qi_ai'));
reset role;
select pg_temp.check('apply_review: card Review, AI cloze stays ready, log with answer',
  (select state = 2 and reps = 2 from cards where id = :'card1')
  and (select status = 'ready' and used_at is not null from quiz_items where id = :'qi_ai')
  and (select answer_text = 'quede en blanco' and is_correct and latency_ms = 4200 from review_logs where id = :'log1'));
select pg_temp.check('apply_review: session counters',
  (select seen_count = 1 and correct_count = 1 and composed_count = 0 from quiz_sessions));

-- ---------------- complete_quiz_session · streak ----------------
-- v4: streak은 오늘 목표를 채워야 — 기한 지난 카드가 남지 않게 해서 '목표 달성'으로 (목표 규칙 자체는 v4.sql)
update public.cards set due = now() + interval '10 days';
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.complete_quiz_session('5e550000-0000-0000-0000-000000000001') as done1 \gset
select pg_temp.check('complete: counts + streak 1', (:'done1'::jsonb ->> 'seen_count')::int = 1
  and (:'done1'::jsonb ->> 'streak_days')::int = 1);
insert into quiz_sessions (id, local_date) values ('5e550000-0000-0000-0000-000000000002', :'d1');
select (public.complete_quiz_session('5e550000-0000-0000-0000-000000000002') ->> 'streak_days')::int as s_same \gset
insert into quiz_sessions (id, local_date) values ('5e550000-0000-0000-0000-000000000003', :'d2');
insert into quiz_sessions (id, local_date) values ('5e550000-0000-0000-0000-000000000004', :'d3');
-- 그날 한 문제는 풀어야 달성 (20261218140000_streak_needs_solve) — 오늘 · 내일 세션에 하나씩
reset role;
insert into public.review_logs (card_id, user_id, session_id, rating, judged_by)
select :'card1', 'aaaaaaaa-0000-0000-0000-000000000001', s, 3, 'self'
  from unnest(array['5e550000-0000-0000-0000-000000000003', '5e550000-0000-0000-0000-000000000004']::uuid[]) s;
set local role authenticated;
select (public.complete_quiz_session('5e550000-0000-0000-0000-000000000003') ->> 'streak_days')::int as s_next \gset
-- 사흘 전에 마지막으로 했던 것으로 바꿔 하루를 비운다
reset role;
update public.profiles set last_study_date = :'d1'::date - 1 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
set local role authenticated;
select (public.complete_quiz_session('5e550000-0000-0000-0000-000000000004') ->> 'streak_days')::int as s_gap \gset
select pg_temp.check('streak: same day stays 1, next day 2, after a gap back to 1',
  :s_same = 1 and :s_next = 2 and :s_gap = 1);
select pg_temp.check('quiz_completed events (4), first_today only once on the first day',
  (select count(*) from events where name = 'quiz_completed') = 4
  and (select count(*) from events where name = 'quiz_completed' and props ->> 'local_date' = :'d1'
         and (props ->> 'first_today')::boolean) = 1);
select pg_temp.expect_fail('complete: other user''s session refused', $q$select public.complete_quiz_session('00000000-0000-0000-0000-000000000000')$q$);

-- ---------------- add_sense ----------------
select id as expr1 from expressions where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' \gset
select public.add_sense(:'expr1', '  멍해지다 ') as s_new \gset
select pg_temp.check('add_sense: sense(user) + card + flashcard',
  (select created_by = 'user' and meaning = '멍해지다' from senses where id = :'s_new')
  and exists (select 1 from cards where sense_id = :'s_new')
  and (select type from quiz_items where sense_id = :'s_new') = 'flashcard');
select pg_temp.expect_fail('add_sense: empty meaning', format($q$select public.add_sense(%L, '  ')$q$, :'expr1'));
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.expect_fail('add_sense: other user''s expression', format($q$select public.add_sense(%L, 'x')$q$, :'expr1'));
reset role;

\o
select 'rpc_v1: all checks passed' as result;
rollback;
