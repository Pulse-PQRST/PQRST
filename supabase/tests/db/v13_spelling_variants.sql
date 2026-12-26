-- 표기만 다른 표현 (expression_match_key, find_owned_senses, apply_confirm, 덱) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v13_spelling_variants.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;
create function pg_temp.same(p_lang text, a text, b text) returns boolean language sql as $$
  select public.expression_match_key(p_lang, a) = public.expression_match_key(p_lang, b) $$;
-- 직접 입력으로 저장 (confirm.ts처럼 먼저 find_owned_senses로 같은 뜻을 찾는다)
create function pg_temp.save(p_lang text, p_text text, p_meaning text, p_reading text default null) returns text language plpgsql as $$
declare
  c_uid constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_cap uuid; v_sense text; r jsonb;
begin
  insert into public.captures (user_id, lang, source, raw_text) values (c_uid, p_lang, 'in_app_text', 'x') returning id into v_cap;
  select s.value ->> 'id' into v_sense
    from jsonb_array_elements(public.find_owned_senses(c_uid, p_lang,
           jsonb_build_array(jsonb_build_object('text', p_text, 'readings', to_jsonb(array_remove(array[p_reading], null))))) -> 0 -> 'owned') o,
         jsonb_array_elements(o.value -> 'senses') s
   where public.meaning_parts(s.value ->> 'meaning') && public.meaning_parts(p_meaning) limit 1;
  r := public.apply_confirm(c_uid, jsonb_build_object('capture_id', v_cap, 'lang', p_lang, 'source', 'in_app_text', 'items',
    jsonb_build_array(jsonb_build_object('expression', p_text, 'manual', true, 'senses', jsonb_build_array(
      jsonb_build_object('meaning', p_meaning, 'reading', p_reading, 'matched_sense_id', v_sense))))));
  return r -> 'items' -> 0 ->> 'expression' || ':' || (r -> 'items' -> 0 ->> 'outcome');
end $$;
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');

-- ---------------- 비교용 표기 ----------------
select pg_temp.check('hyphen', pg_temp.same('en', 'low-key', 'lowkey') and pg_temp.same('fr', 'week-end', 'weekend') and pg_temp.same('en', 'state-of-the-art', 'stateoftheart'));
select pg_temp.check('re- keeps its hyphen', not pg_temp.same('en', 're-sign', 'resign'));
select pg_temp.check('hyphen at an edge stays', not pg_temp.same('en', '-ish', 'ish'));
select pg_temp.check('es definite article', pg_temp.same('es', 'la casa', 'casa') and pg_temp.same('es', 'El Fin de semana', 'fin de semana'));
select pg_temp.check('es indefinite article stays', not pg_temp.same('es', 'un poco', 'poco'));
select pg_temp.check('es article alone, or part of a word', public.expression_match_key('es', 'la') = 'la' and public.expression_match_key('es', 'lago') = 'lago');
select pg_temp.check('fr article', pg_temp.same('fr', 'l''eau', 'eau') and pg_temp.same('fr', 'l’eau', 'eau') and pg_temp.same('fr', 'le livre', 'livre'));
select pg_temp.check('en articles stay', not pg_temp.same('en', 'a few', 'few') and not pg_temp.same('en', 'the other day', 'other day'));
select pg_temp.check('one''s', pg_temp.same('en', 'make up one''s mind', 'make up your mind') and pg_temp.same('en', 'make up my mind', 'make up his mind'));
select pg_temp.check('one''s: whole words in expressions only', public.expression_match_key('en', 'her') = 'her' and public.expression_match_key('en', 'other history') = 'other history');
select pg_temp.check('accents stay', not pg_temp.same('es', 'papa', 'papá'));

-- ---------------- 저장 ----------------
select pg_temp.check('first save', pg_temp.save('en', 'low-key', '은근히') = 'low-key:new');
select pg_temp.check('same meaning → re-save, first spelling stays', pg_temp.save('en', 'lowkey', '은근히') = 'low-key:resaved');
select pg_temp.check('other meaning → same expression', pg_temp.save('en', 'lowkey', '수수한') = 'low-key:new_sense');
select pg_temp.check('es', pg_temp.save('es', 'el capital', '자본') = 'el capital:new' and pg_temp.save('es', 'la capital', '수도') = 'el capital:new_sense');
select pg_temp.check('another language is another expression', pg_temp.save('fr', 'capital', '자본') = 'capital:new');
select pg_temp.check('exact spelling first', pg_temp.save('es', 'el capital', '원금') = 'el capital:new_sense');

select pg_temp.check('ja: kanji saved, kana typed', pg_temp.save('ja', '食べる', '먹다', 'たべる') = '食べる:new' and pg_temp.save('ja', 'たべる', '먹다', 'たべる') = '食べる:resaved');
select pg_temp.check('ja: kana saved without a reading, kanji typed', pg_temp.save('ja', 'のむ', '마시다') = 'のむ:new' and pg_temp.save('ja', '飲む', '마시다', 'のむ') = 'のむ:resaved');
select pg_temp.check('ja: same reading, other meaning → apart', pg_temp.save('ja', '橋', '다리', 'はし') = '橋:new' and pg_temp.save('ja', 'はし', '젓가락', 'はし') = 'はし:new');
select pg_temp.check('ja: two kanji words with the same reading stay apart', pg_temp.save('ja', '端', '다리', 'はし') = '端:new');
select pg_temp.check('ja: katakana and hiragana', pg_temp.save('ja', 'ゴミ', '쓰레기') = 'ゴミ:new' and pg_temp.save('ja', 'ごみ', '쓰레기') = 'ゴミ:resaved');

-- ---------------- 덱 ----------------
select pg_temp.check('deck: owned under another spelling', public.owns_deck_card('aaaaaaaa-0000-0000-0000-000000000001', 'ja', 'たべる', 'たべる', '먹다'));
select pg_temp.check('deck: kana with another meaning is not owned', not public.owns_deck_card('aaaaaaaa-0000-0000-0000-000000000001', 'ja', 'かむ', 'かむ', '씹다'));
select pg_temp.check('deck: someone else''s words do not count', not public.owns_deck_card('bbbbbbbb-0000-0000-0000-000000000002', 'ja', 'たべる', 'たべる', '먹다'));

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true);
select public.add_deck('es', 'A1', array['daily']);
select pg_temp.check('deck: adding again adds nothing', public.add_deck('es', 'A1', array['daily']) = 0);
select pg_temp.check('deck: all counted as owned', (select bool_and((x ->> 'have') = (x ->> 'total')) from jsonb_array_elements(public.list_topic_decks('es', 'A1')) x where x ->> 'topic' = 'daily'));
-- 앱이 직접 고치는 칸 (senses.meaning·tip, deleted_at)은 그대로 된다
update public.senses set meaning = meaning || ' ' where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
update public.expressions set deleted_at = now() where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.check('app can still edit and delete; deleted words can be added again', public.add_deck('es', 'A1', array['daily']) = 30);
select public.add_deck('ja', 'A1', array['daily']);
update public.senses set tip = 'x' where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and reading is not null;
select pg_temp.check('app can edit ja senses', (select count(*) from public.senses where tip = 'x') > 0);
reset role;

\o
select 'v13: all checks passed' as result;
rollback;
