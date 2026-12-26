-- 주제별 덱에 실제 내용이 다 들어갔는지 (언어 5 × 난이도 4 × 덱 4). 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v10_deck_content.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.check('80 decks', (select count(*) = 5 * 4 * 4 from (select distinct lang, level, topic from public.deck_cards) x));
select pg_temp.check('30 cards each, positions 0-29', not exists (
  select 1 from public.deck_cards group by lang, level, topic having count(*) <> 30 or min(position) <> 0 or max(position) <> 29));
-- 겹치면 여러 주제를 골랐을 때 30개가 안 된다.
select pg_temp.check('no expression twice in a language', not exists (
  select 1 from public.deck_cards group by lang, public.normalize_expression(expression) having count(*) > 1));
select pg_temp.check('6 sentences with one blank and an accepted answer', not exists (
  select 1 from public.deck_cards d where jsonb_array_length(d.sentences) <> 6 or exists (
    select 1 from jsonb_array_elements(d.sentences) s
     where array_length(string_to_array(s ->> 'sentence', '___'), 1) <> 2
        or coalesce(s ->> 'translation', '') = '' or not (s -> 'accepted') ? (s ->> 'answer'))));
select pg_temp.check('ja and zh have readings, others do not', not exists (
  select 1 from public.deck_cards where (reading is not null) <> (lang in ('ja','zh'))));
select pg_temp.check('fr punctuation does not break the line', not exists (
  select 1 from public.deck_cards d, jsonb_array_elements(d.sentences) s where d.lang = 'fr' and s ->> 'sentence' ~ ' [?!:;»]|« '));

select pg_temp.check('every translation has marks inside the text', not exists (
  select 1 from public.deck_cards d, jsonb_array_elements(d.sentences) s
   where coalesce(jsonb_array_length(s -> 'translation_marks'), 0) = 0 or s ->> 'translation' like '%*%'));
select pg_temp.check('every ja sentence with kanji has furigana', not exists (
  select 1 from public.deck_cards d, jsonb_array_elements(d.sentences) s
   where d.lang = 'ja' and s ->> 'sentence' ~ '[一-龯]' and s -> 'furigana' is null));
select pg_temp.check('compose gives the situation only', not exists (
  select 1 from public.deck_cards where compose ->> 'prompt' ~ '넣어 한|써 ?보세요'));
select pg_temp.check('some cards have tags, most do not; one topic at most', (select count(*) filter (where tags <> '{}') between 1 and count(*) / 2
    and bool_and(cardinality(array_remove(tags, 'slang')) <= 1) from public.deck_cards));

-- 온보딩이 부르는 그대로: 언어마다 주제 2·3·4개와 주제 없음이 모두 30개
insert into auth.users (id)
select ('bbbbbbbb-0000-0000-0000-00000000000' || i)::uuid from generate_series(1, 5) i;
create function pg_temp.adds_30(p_user int, p_topics text[]) returns boolean language plpgsql as $$
declare v_uid text := 'bbbbbbbb-0000-0000-0000-00000000000' || p_user; r record;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_uid, true);
  for r in select l, lv from unnest(array['en','es','fr','ja','zh']) l, unnest(array['A1','A2','B1','B2']) lv loop
    if public.add_deck(r.l, r.lv, p_topics) <> 30 then raise exception '% % %', r.l, r.lv, p_topics; end if;
  end loop;
  return true;
end $$;
grant execute on function pg_temp.adds_30(int, text[]) to authenticated;
set local role authenticated;
select pg_temp.check('no topic', pg_temp.adds_30(1, null));
select pg_temp.check('2 topics', pg_temp.adds_30(2, '{travel,media}'));
select pg_temp.check('3 topics', pg_temp.adds_30(3, '{daily,work,media}'));
select pg_temp.check('4 topics', pg_temp.adds_30(4, '{daily,travel,work,media}'));
reset role;
\o
\echo 'v10 deck content ok'
rollback;
