-- 지우면 내용이 서버에서도 사라지고 기록은 남는지. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/real_delete.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
\ir lib/helpers.sql
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');

-- c1: 검토를 마친 사진(표현 e1, e2), c2: 검토 전 글, c3: 자동 저장(e3)된 검토 전 글
insert into public.captures (id, user_id, lang, source, raw_text, image_path, source_app, status, llm_output, reviewed_at) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'share_image', 'He took off. I give up.', 'aaaaaaaa-0000-0000-0000-000000000001/1.jpg', 'X', 'done', '{"a":1}', now()),
  ('c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'share_text', 'secret text', null, 'X', 'analyzing', null, null),
  ('c0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'share_text', 'She ran into him.', null, 'X', 'done', '{"a":1}', null);
insert into public.candidates (capture_id, user_id, position, expression, base_form, senses, context_sentence, state) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 'took off', 'take off', '[{"meaning":"이륙하다"}]', 'He took off.', 'saved'),
  ('c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 'secret', null, '[{"meaning":"비밀"}]', 'secret text', 'pending'),
  ('c0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 'ran into', 'run into', '[{"meaning":"마주치다"}]', 'She ran into him.', 'saved'),
  ('c0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 'him', null, '[{"meaning":"그를"}]', 'She ran into him.', 'pending');
insert into public.expressions (id, user_id, lang, text, base_form) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'took off', 'take off'),
  ('e0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'give up', null),
  ('e0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'ran into', 'run into');
insert into public.senses (id, expression_id, user_id, meaning, reading, tip) values
  ('50000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '이륙하다', 'r', 'tip'),
  ('50000000-0000-0000-0000-000000000011', 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '벗다', null, null),
  ('50000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '포기하다', null, null),
  ('50000000-0000-0000-0000-000000000003', 'e0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '마주치다', null, null);
insert into public.contexts (sense_id, user_id, sentence, translation, source, capture_id) values
  ('50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'He took off.', '그는 이륙했다.', 'share_image', 'c0000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'I give up.', '포기해.', 'share_image', 'c0000000-0000-0000-0000-000000000001'),
  ('50000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'She ran into him.', '마주쳤다.', 'share_text', 'c0000000-0000-0000-0000-000000000003');
insert into public.cards (id, sense_id, user_id) values
  ('d0000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001');
insert into public.quiz_items (id, sense_id, user_id, type, prompt, accepted_answers, model_answer) values
  ('90000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'cloze_saved', '{"sentence":"He ___."}', '{took off}', 'He took off.');
insert into public.review_logs (user_id, card_id, quiz_item_id, rating, is_correct, judged_by, answer_text, feedback, result) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000001', 3, true, 'rule', 'took off', '{"a":1}', '{"a":1}');
insert into storage.objects (bucket_id, name) values ('captures', 'aaaaaaaa-0000-0000-0000-000000000001/1.jpg');

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');

-- ---------- 뜻 추가: 지울 뜻과는 겹쳐도 된다 ----------
select pg_temp.expect_fail('overlapping sense is refused',
  $q$select public.add_sense('e0000000-0000-0000-0000-000000000001', '벗다')$q$, 'sense_exists');
select public.add_sense('e0000000-0000-0000-0000-000000000001', '벗다', null, array['50000000-0000-0000-0000-000000000011']::uuid[]);

-- ---------- 뜻 지우기 ----------
update public.senses set deleted_at = now() where id = '50000000-0000-0000-0000-000000000011';
select pg_temp.check('deleted sense is blank, others stay',
  (select meaning = '' from public.senses where id = '50000000-0000-0000-0000-000000000011')
  and (select meaning = '이륙하다' from public.senses where id = '50000000-0000-0000-0000-000000000001'));
select pg_temp.expect_fail('deleted sense cannot come back',
  $q$update public.senses set deleted_at = null where id = '50000000-0000-0000-0000-000000000011'$q$, 'already_deleted');

-- ---------- 표현 지우기 ----------
update public.expressions set deleted_at = now() where id = 'e0000000-0000-0000-0000-000000000001';
select pg_temp.check('expression and senses are blank',
  (select text = '' and base_form is null from public.expressions where id = 'e0000000-0000-0000-0000-000000000001')
  and (select bool_and(meaning = '' and reading is null and tip is null and deleted_at is not null)
         from public.senses where expression_id = 'e0000000-0000-0000-0000-000000000001'));
select pg_temp.check('sentence, question and answer are blank',
  (select sentence is null and translation is null from public.contexts where sense_id = '50000000-0000-0000-0000-000000000001')
  and (select prompt = '{}' and accepted_answers = '{}' and model_answer is null and status = 'retired'
         from public.quiz_items where id = '90000000-0000-0000-0000-000000000001')
  and (select answer_text is null and feedback is null and result is null from public.review_logs));
select pg_temp.check('score and date stay', (select rating = 3 and is_correct and created_at is not null from public.review_logs));
select pg_temp.check('capture stays while another expression uses it',
  (select raw_text is not null and purged_at is null from public.captures where id = 'c0000000-0000-0000-0000-000000000001')
  and (select count(*) = 0 from public.purged_photos()));
update public.expressions set deleted_at = now() where id = 'e0000000-0000-0000-0000-000000000002';
select pg_temp.check('capture goes with its last expression',
  (select raw_text is null and llm_output is null and source_app is null and purged_at is not null
     from public.captures where id = 'c0000000-0000-0000-0000-000000000001')
  and (select bool_and(expression = '' and base_form is null and senses = '[]' and context_sentence is null)
         from public.candidates where capture_id = 'c0000000-0000-0000-0000-000000000001'));
select pg_temp.check('its photo is listed for deletion',
  (select array_agg(p) = '{aaaaaaaa-0000-0000-0000-000000000001/1.jpg}' from public.purged_photos() p));

-- ---------- 검토 목록에서 지우기 ----------
update public.captures set dismissed_at = now() where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.expect_fail('dismissed capture cannot come back',
  $q$update public.captures set dismissed_at = null where id = 'c0000000-0000-0000-0000-000000000002'$q$, 'already_deleted');
reset role;
-- 지운 뒤에 분석이 끝남
insert into public.candidates (capture_id, user_id, position, expression, senses, context_sentence) values
  ('c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 'late', '[{"meaning":"늦은"}]', 'secret text');
update public.captures set status = 'done', raw_text = 'secret text', llm_output = '{"a":1}' where id = 'c0000000-0000-0000-0000-000000000002';
select pg_temp.check('late analysis does not bring it back',
  (select raw_text is null and llm_output is null and status = 'done' from public.captures where id = 'c0000000-0000-0000-0000-000000000002')
  and (select bool_and(expression = '' and context_sentence is null) from public.candidates where capture_id = 'c0000000-0000-0000-0000-000000000002'));
set local role authenticated;
update public.captures set dismissed_at = now() where id = 'c0000000-0000-0000-0000-000000000003';
select pg_temp.check('auto-saved expression survives, the rest goes',
  (select raw_text is null from public.captures where id = 'c0000000-0000-0000-0000-000000000003')
  and (select array_agg(expression order by position) = '{ran into,""}' from public.candidates where capture_id = 'c0000000-0000-0000-0000-000000000003')
  and (select sentence is not null from public.contexts where sense_id = '50000000-0000-0000-0000-000000000003'));
update public.expressions set deleted_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
select pg_temp.check('then it goes too',
  (select bool_and(expression = '') from public.candidates where capture_id = 'c0000000-0000-0000-0000-000000000003'));

-- ---------- 지운 뒤에 채점이 끝남 ----------
reset role;
select public.apply_review('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object(
  'card_id', 'd0000000-0000-0000-0000-000000000001', 'quiz_item_id', '90000000-0000-0000-0000-000000000001',
  'rating', 3, 'is_correct', true, 'judged_by', 'llm', 'answer_text', 'secret answer',
  'feedback', '{"text":"secret"}'::jsonb, 'result', '{"correct_answer":"secret"}'::jsonb,
  'request_id', 'f0000000-0000-0000-0000-000000000001',
  'card', jsonb_build_object('due', now(), 'stability', 1, 'difficulty', 5, 'elapsed_days', 0, 'scheduled_days', 1,
                             'learning_steps', 0, 'reps', 1, 'lapses', 0, 'state', 2, 'last_review', now())));
select pg_temp.check('late grading keeps the score, not the answer',
  (select rating = 3 and is_correct and answer_text is null and feedback is null and result is null
     from public.review_logs where request_id = 'f0000000-0000-0000-0000-000000000001'));
set local role authenticated;

-- ---------- 남의 것 ----------
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.check('photos of someone else are not listed', (select count(*) = 0 from public.purged_photos()));
select pg_temp.expect_fail('app cannot set purged_at', $q$update public.captures set purged_at = now()$q$);
reset role;
rollback;
