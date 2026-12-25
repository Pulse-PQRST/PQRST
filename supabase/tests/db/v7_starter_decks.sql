-- 기본 덱(list_topic_decks, add_deck) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v7_starter_decks.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
create function pg_temp.expect_fail(label text, stmt text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'ok    %  (%)', label, sqlerrm; return; end;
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

-- ---------------- 내용 ----------------
select pg_temp.check('every language has 4 levels × 30', (select count(*) >= 16 and count(*) % 4 = 0 and min(n) = 30 and max(n) = 30
  from (select count(*) as n from public.deck_cards where topic = 'travel' group by lang, level) x));
select pg_temp.check('every deck mixes words and idioms/phrases', (select bool_and(w >= 10 and p >= 5) from (
  select count(*) filter (where kind = 'word') as w, count(*) filter (where kind <> 'word') as p from public.deck_cards where topic = 'travel' group by lang, level) x));
select pg_temp.check('no duplicate expression within a language', not exists (
  select 1 from public.deck_cards where topic = 'travel' group by lang, public.normalize_expression(expression) having count(*) > 1));
select pg_temp.check('6 distinct sentences each, one blank, accepted has the answer', not exists (
  select 1 from public.deck_cards d
   where jsonb_array_length(d.sentences) <> 6
      or (select count(distinct s ->> 'sentence') from jsonb_array_elements(d.sentences) s) <> 6
      or exists (select 1 from jsonb_array_elements(d.sentences) s
                  where array_length(string_to_array(s ->> 'sentence', '___'), 1) <> 2
                     or not (s -> 'accepted') ? (s ->> 'answer') or coalesce(s ->> 'translation', '') = '')));
select pg_temp.check('ja·zh have readings', not exists (select 1 from public.deck_cards where lang in ('ja', 'zh') and reading is null));

-- ---------------- 추가 ----------------
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
update public.profiles set target_lang = 'es', quiz_size = 30;
-- 이미 저장한 표현은 건너뛴다
insert into public.expressions (user_id, lang, text) values ('aaaaaaaa-0000-0000-0000-000000000001', 'es', 'Maleta');
set local role anon;
select pg_temp.expect_fail('anon cannot add a deck', $$select public.add_deck('es', 'A1', '{travel}')$$);
reset role;
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.expect_fail('deck_cards is not readable directly', 'select * from public.deck_cards');
select pg_temp.expect_fail('unknown deck', $$select public.add_deck('xx', 'A1')$$);
select pg_temp.check('list before: have 1 of 30', (select public.list_topic_decks('es', 'A1') -> 1 ->> 'have') = '1');
select pg_temp.check('add 29 (maleta already saved)', public.add_deck('es', 'A1', '{travel}') = 29);
select pg_temp.check('adding again adds nothing', public.add_deck('es', 'A1', '{travel}') = 0);
select pg_temp.check('list after: 30 of 30, other levels 0',
  (select public.list_topic_decks('es', 'A1') -> 1 ->> 'have') = '30' and (select public.list_topic_decks('es', 'A2') -> 1 ->> 'have') = '0');
select pg_temp.check('10 new cards today, all flashcards with a sentence', (select count(*) = 10 and bool_and(x ->> 'type' = 'flashcard' and x ->> 'context' is not null)
  from jsonb_array_elements(public.today_quiz(30)) x));
reset role;
select pg_temp.check('9 quiz items per sense: a, b, d, e and 5 × c', (select bool_and(n = 9 and c = 5) from (
  select count(*) as n, count(*) filter (where q.type = 'cloze_ai') as c
    from public.senses s join public.quiz_items q on q.sense_id = s.id where s.created_by = 'deck' group by s.id) x));
select pg_temp.check('article on the flashcard front',
  (select q.prompt ->> 'front' from public.quiz_items q join public.senses s on s.id = q.sense_id join public.expressions e on e.id = s.expression_id
    where e.text = 'billete' and q.type = 'flashcard') = 'el billete');
select pg_temp.check('nothing for the other user', not exists (select 1 from public.expressions where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'));
set local role service_role;
select pg_temp.check('deck is not counted as saves', not exists (
  select 1 from admin.saves_daily where day = (now() at time zone 'Asia/Seoul')::date and contexts_saved + senses_ai + senses_user > 0)
  and not exists (select 1 from admin.top_expressions where norm_key = 'billete'));
reset role;
\o
\echo 'v7 starter decks ok'
rollback;
