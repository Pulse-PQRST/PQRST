-- 새 문장 5개 돌려 쓰기(pick_quiz_item) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/five_sentences.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
\ir lib/helpers.sql
grant execute on all functions in schema pg_temp to authenticated, service_role;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001');
update public.profiles set target_lang = 'en' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into public.expressions (id, user_id, lang, text) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'give up');
insert into public.senses (id, expression_id, user_id, meaning) values
  ('50000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '포기하다');
insert into public.cards (id, sense_id, user_id, due) values
  ('c0000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', now() - interval '1 minute');
insert into public.quiz_items (sense_id, user_id, type, prompt)
select '50000000-0000-0000-0000-000000000001'::uuid, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid, t.type, t.prompt
  from (values ('flashcard', '{}'::jsonb), ('cloze_saved', '{"sentence":"saved ___"}'), ('compose_saved', '{}'), ('compose_ai', '{}')) t(type, prompt)
union all
select '50000000-0000-0000-0000-000000000001'::uuid, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'cloze_ai',
       jsonb_build_object('sentence', 'new ' || n || ' ___', 'n', n) from generate_series(4, 0, -1) n;

-- 카드 상태를 정하고 today_quiz가 고른 문제를 돌려준 뒤, 그 문제를 푼 것으로 표시
create function pg_temp.next(p_state int, p_reps int, p_stability float) returns text language plpgsql as $$
declare q jsonb;
begin
  update public.cards set state = p_state, reps = p_reps, stability = p_stability, due = now() - interval '1 minute';
  set local role authenticated;
  q := public.today_quiz(20) -> 0;
  if public.extra_quiz(20) -> 0 ->> 'quiz_item_id' <> q ->> 'quiz_item_id' then raise exception 'extra_quiz picks another item'; end if;
  reset role;
  perform public.apply_review('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object(
    'card_id', q ->> 'card_id', 'quiz_item_id', q ->> 'quiz_item_id', 'rating', 3, 'judged_by', 'rule',
    'fsrs_log', '{}'::jsonb,
    'card', jsonb_build_object('due', now(), 'stability', 1, 'difficulty', 5, 'elapsed_days', 0, 'scheduled_days', 1,
                               'learning_steps', 0, 'reps', p_reps, 'lapses', 0, 'state', p_state, 'last_review', now())));
  -- now()는 한 트랜잭션에서 그대로라 순서를 알 수 있게 벌려 둠
  update public.quiz_items set used_at = clock_timestamp() where id = (q ->> 'quiz_item_id')::uuid;
  return coalesce(nullif(q ->> 'type', 'cloze_ai'), q -> 'prompt' ->> 'sentence');
end $$;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');

select pg_temp.check('New → flashcard', pg_temp.next(0, 0, 0) = 'flashcard');
select pg_temp.check('Learning → saved sentence', pg_temp.next(1, 1, 2) = 'cloze_saved');
select pg_temp.check('Review, not familiar (6.9 days) → saved sentence only',
  pg_temp.next(2, 2, 6.9) = 'compose_saved' and pg_temp.next(2, 3, 6.9) = 'cloze_saved');
select pg_temp.check('familiar → five new sentences in turn, then the first again',
  array[pg_temp.next(2, 4, 7), pg_temp.next(2, 5, 20), pg_temp.next(2, 7, 20), pg_temp.next(2, 8, 20), pg_temp.next(2, 10, 20), pg_temp.next(2, 11, 20)]
  = array['new 0 ___', 'new 1 ___', 'new 2 ___', 'new 3 ___', 'new 4 ___', 'new 0 ___']);
select pg_temp.check('familiar, every third → new compose', pg_temp.next(2, 6, 20) = 'compose_ai');
select pg_temp.check('wrong answer (Relearning) → back to the saved sentence', pg_temp.next(3, 7, 1.5) = 'cloze_saved');

-- 저장한 문장이 없는 뜻: 익숙해지기 전에는 새 문장 하나만 되풀이
delete from public.quiz_items where type in ('cloze_saved', 'compose_saved');
select pg_temp.check('no saved sentence → the first new sentence until familiar',
  pg_temp.next(1, 1, 2) = 'new 0 ___' and pg_temp.next(2, 2, 3) = 'new 0 ___' and pg_temp.next(2, 3, 3) = 'new 0 ___');
select pg_temp.check('then other sentences', pg_temp.next(2, 4, 9) = 'new 1 ___');

-- 작문을 채점하는 사이 뜻을 고쳤다. 빼 둔 옛 뜻의 작문이 'used'가 되면 새 뜻의 작문을 만들지 않는다
update public.quiz_items set status = 'ready' where type = 'compose_ai';
update public.senses set meaning = '그만두다';
select public.apply_review('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object(
  'card_id', 'c0000000-0000-0000-0000-000000000001', 'quiz_item_id', (select id from public.quiz_items where type = 'compose_ai'),
  'rating', 3, 'judged_by', 'llm',
  'card', jsonb_build_object('due', now(), 'stability', 1, 'difficulty', 5, 'elapsed_days', 0, 'scheduled_days', 1,
                             'learning_steps', 0, 'reps', 1, 'lapses', 0, 'state', 2, 'last_review', now())));
select pg_temp.check('a retired compose stays retired',
  (select status = 'retired' and used_at is not null from public.quiz_items where type = 'compose_ai'));

\o
\echo 'v6 five sentences ok'
rollback;
