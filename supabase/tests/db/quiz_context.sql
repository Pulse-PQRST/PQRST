-- 저장한 문장으로 만든 문제에는 그 문장과 번역이 간다 (quiz_cards). 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/quiz_context.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
\ir lib/helpers.sql
create function pg_temp.item(p_type text) returns text language sql as $$
  select concat_ws(' | ', x ->> 'context', x ->> 'context_translation')
    from jsonb_array_elements(public.today_quiz(50)) x where x ->> 'type' = p_type $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001');
update public.profiles set target_lang = 'en';
insert into public.expressions (id, user_id, lang, text) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'spill the beans');
insert into public.senses (id, expression_id, user_id, meaning) values
  ('dddddddd-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '비밀을 누설하다');
insert into public.cards (sense_id, user_id, state, reps, stability, due) values
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 2, 2, 3, now() - interval '1 minute');
-- 같은 표현을 두 번 저장했다. 문제는 처음 저장한 문장으로만 만들어져 있다
insert into public.contexts (id, sense_id, user_id, sentence, translation, source, saved_at) values
  ('ffffffff-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'First.', '처음.', 'share_text', now() - interval '1 day'),
  ('ffffffff-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Second.', '다음.', 'share_text', now());
insert into public.quiz_items (sense_id, user_id, type, prompt, model_answer, context_id) values
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'flashcard', '{}', null, null),
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'cloze_saved', '{"sentence":"___."}', 'First', 'ffffffff-0000-0000-0000-000000000001'),
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'compose_saved', '{"context":"First."}', 'First.', 'ffffffff-0000-0000-0000-000000000001');

select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.check('compose uses its own sentence', pg_temp.item('compose_saved') = 'First. | 처음.');
update public.cards set state = 1;
select pg_temp.check('cloze uses its own sentence', pg_temp.item('cloze_saved') = 'First. | 처음.');
update public.cards set state = 0, reps = 0;
select pg_temp.check('a flashcard shows the latest sentence', pg_temp.item('flashcard') = 'Second. | 다음.');
-- 문제를 만든 문장을 지웠으면 가장 최근 문장
update public.cards set state = 2, reps = 2;
delete from public.contexts where id = 'ffffffff-0000-0000-0000-000000000001';
select pg_temp.check('falls back to the latest sentence', pg_temp.item('compose_saved') = 'Second. | 다음.');
rollback;
