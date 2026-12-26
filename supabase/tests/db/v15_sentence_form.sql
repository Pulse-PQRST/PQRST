-- 플래시카드 예문에 나온 형태(sentence_form, today_quiz·extra_quiz의 form) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v15_sentence_form.sql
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
create function pg_temp.form_of(p_expression text) returns text language sql as $$
  select x ->> 'form' from jsonb_array_elements(public.today_quiz(50)) x where x ->> 'expression' = p_expression $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');

update public.profiles set target_lang = 'en';

-- ---------------- 덱: 모든 언어, 레벨, 주제에서 예문에 나온 형태를 안다 ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.add_deck(l, v, array[t]) from unnest(array['en','es','fr','ja','zh']) l, unnest(array['A1','A2','B1','B2']) v, unnest(array['daily','travel','work','media']) t;
reset role;
select pg_temp.check('decks: the form is known and is in the sentence, every card', (
  select count(*) > 2000 and bool_and(coalesce(position(f in x.sentence) > 0, false))
    from public.contexts x cross join lateral public.sentence_form(x.sense_id, x.sentence) f where x.source = 'deck'));
delete from public.expressions;

-- ---------------- 내가 저장한 것 ----------------
insert into public.captures (id, user_id, lang, source, raw_text, status) values
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'share_text', 'x', 'done'),
  ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'share_text', 'x', 'done');
insert into public.expressions (id, user_id, lang, text, base_form) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'stayed up late', 'stay up late'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'gave up', 'give up'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'bored', null);
insert into public.senses (id, expression_id, user_id, meaning, created_by)
select replace(id::text, 'eeeeeeee', 'dddddddd')::uuid, id, user_id, '뜻', 'ai' from public.expressions;
insert into public.cards (sense_id, user_id, due) select id, user_id, now() - interval '1 minute' from public.senses;
insert into public.quiz_items (sense_id, user_id, type, prompt, model_answer)
select id, user_id, 'flashcard', case when id::text like '%2' then '{"example":"She gives up easily."}' else '{}' end::jsonb, null from public.senses;
insert into public.contexts (sense_id, user_id, sentence, source, capture_id, saved_at) values
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'I stayed up late.', 'share_text', 'cccccccc-0000-0000-0000-000000000001', now() - interval '1 day'),
  ('dddddddd-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'Edited by hand.', 'manual', null, now());
insert into public.quiz_items (sense_id, user_id, type, prompt, model_answer) values
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'cloze_saved', '{"sentence":"I ___."}', 'stayed up late'),
  ('dddddddd-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'cloze_ai', '{"sentence":"She ___ easily.","n":0}', 'gives up');
set local role authenticated;
select pg_temp.check('saved sentence', pg_temp.form_of('stay up late') = 'stayed up late');
select pg_temp.check('AI example when there is no saved sentence', pg_temp.form_of('give up') = 'gives up');
select pg_temp.check('unknown is null, the card still comes', pg_temp.form_of('bored') is null and jsonb_array_length(public.today_quiz(50)) = 3);
reset role;

-- 다시 저장한 문장은 빈칸 문제가 없어서 추출한 표현으로 찾는다
insert into public.candidates (capture_id, user_id, position, expression, base_form, senses, state) values
  ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 'tired', null, '[]', 'saved'),
  ('cccccccc-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 'staying up late', 'stay up late', '[]', 'saved');
insert into public.contexts (sense_id, user_id, sentence, source, capture_id) values
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Staying up late makes me tired.', 'share_text', 'cccccccc-0000-0000-0000-000000000002');
update public.cards set due = now() + interval '1 day' where sense_id = 'dddddddd-0000-0000-0000-000000000002';
update public.cards set state = 1 where sense_id = 'dddddddd-0000-0000-0000-000000000001';
set local role authenticated;
select pg_temp.check('resaved sentence uses the extracted form',
  public.sentence_form('dddddddd-0000-0000-0000-000000000001', 'Staying up late makes me tired.') = 'staying up late');
select pg_temp.check('only flashcards carry it', pg_temp.form_of('stay up late') is null
  and exists (select 1 from jsonb_array_elements(public.today_quiz(50)) x where x ->> 'type' = 'cloze_saved' and x ? 'form'));
select pg_temp.check('extra_quiz too', exists (select 1 from jsonb_array_elements(public.extra_quiz(50)) x where x ->> 'form' = 'gives up'));
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.check('nothing for the other user', public.sentence_form('dddddddd-0000-0000-0000-000000000001', 'I stayed up late.') is null);
reset role;
rollback;
