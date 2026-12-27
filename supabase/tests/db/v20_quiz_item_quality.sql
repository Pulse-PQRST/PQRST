-- 뜻을 고치면 옛 뜻으로 만든 AI 문제가 빠지는지. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v20_quiz_item_quality.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.expressions (id, user_id, lang, text) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'bank');
insert into public.senses (id, expression_id, user_id, meaning)
select ('50000000-0000-0000-0000-00000000000' || n)::uuid, 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '은행 ' || n
  from generate_series(1, 2) n;
insert into public.contexts (sense_id, user_id, sentence, source) values
  ('50000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'We sat on the bank.', 'manual');
insert into public.quiz_items (sense_id, user_id, type, prompt)
select s.id, s.user_id, t.type, t.prompt from public.senses s,
  (values ('flashcard', '{"front":"bank","example":"x","example_translation":"y","furigana":[]}'::jsonb), ('cloze_saved', '{"sentence":"___"}'),
          ('compose_saved', '{}'), ('cloze_ai', '{"sentence":"___"}'), ('compose_ai', '{}')) t(type, prompt);

create function pg_temp.ready(p_n int) returns text[] language sql as $$
  select array_agg(type order by type) from public.quiz_items where sense_id = ('50000000-0000-0000-0000-00000000000' || p_n)::uuid and status = 'ready' $$;
create function pg_temp.front(p_n int) returns jsonb language sql as $$
  select prompt from public.quiz_items where sense_id = ('50000000-0000-0000-0000-00000000000' || p_n)::uuid and type = 'flashcard' $$;

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true);
set local role authenticated;
update public.senses set tip = 'tip' where id = '50000000-0000-0000-0000-000000000001';
update public.senses set meaning = '은행 1 ' where id = '50000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.check('tip or spaces only: items stay', cardinality(pg_temp.ready(1)) = 5 and pg_temp.front(1) ? 'example');

set local role authenticated;
update public.senses set meaning = '강둑' where id::text like '50000000%';
reset role;
select pg_temp.check('new meaning: AI items are retired, saved ones stay',
  pg_temp.ready(1) = array['cloze_saved', 'compose_saved', 'flashcard'] and pg_temp.ready(2) = pg_temp.ready(1));
select pg_temp.check('the AI example goes with its furigana; furigana of a saved sentence stays',
  pg_temp.front(1) = '{"front":"bank"}' and pg_temp.front(2) = '{"front":"bank","furigana":[]}');

\o
select 'v20_quiz_item_quality: all checks passed' as result;
rollback;
