-- 주제별 덱(add_deck의 p_topics, list_topic_decks) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v9_deck_topics.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
create function pg_temp.expect_fail(label text, stmt text, want text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm not like '%' || want || '%' then raise exception 'FAIL  % — got %', label, sqlerrm; end if;
    raise notice 'ok    %  (%)', label, sqlerrm; return;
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
-- 앱은 표현을 직접 지울 수 없어서 (soft delete) 정리만 소유자로
create function pg_temp.clear() returns void language sql security definer as $$ delete from public.expressions where lang = 'xx' $$;
-- 고른 주제로 추가하고 주제별 수를 돌려준다 (가짜 덱의 표현은 '<주제>-<번호>'). 추가한 것은 지운다
create function pg_temp.split(p_topics text[]) returns jsonb language plpgsql as $$
declare v jsonb; n integer;
begin
  n := public.add_deck('xx', 'A1', p_topics);
  select jsonb_object_agg(k, c) || jsonb_build_object('n', n) into v
    from (select split_part(text, '-', 1) as k, count(*) as c from public.expressions where lang = 'xx' group by 1) x;
  perform pg_temp.clear();
  return v;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- 실제 내용에 기대지 않게 가짜 언어로 만든다. A2에는 기본 덱만 있다
insert into public.deck_cards (lang, level, topic, position, expression, meaning, pos, kind, grammar, sentences, compose)
select 'xx', 'A1', tp, i, tp || '-' || i, '뜻', 'noun', 'word',
       case when i = 0 then '{"article":"l''"}'::jsonb when i = 1 then '{"article":"la"}'::jsonb else '{}'::jsonb end,
       (select jsonb_agg(jsonb_build_object('sentence', 'a' || k || ' ___ b', 'answer', tp || '-' || i, 'accepted', jsonb_build_array(tp || '-' || i), 'translation', '번역')) from generate_series(1, 6) k),
       '{"prompt":"써 보세요","model_answer":"x"}'
  from unnest(array['general','daily','travel','work','media','exam']) tp, generate_series(0, 29) i;
insert into public.deck_cards (lang, level, topic, position, expression, meaning, pos, kind, grammar, sentences, compose)
select 'xx', 'A2', 'general', position, 'a2-' || position, meaning, pos, kind, grammar, sentences, compose
  from public.deck_cards where lang = 'xx' and topic = 'general';

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001');
update public.profiles set target_lang = 'xx', quiz_size = 30 where id = 'aaaaaaaa-0000-0000-0000-000000000001';

set local role anon;
select pg_temp.expect_fail('anon cannot add', $$select public.add_deck('xx', 'A1', array['daily'])$$, 'permission denied');
select pg_temp.expect_fail('anon cannot list', $$select public.list_topic_decks('xx', 'A1')$$, 'permission denied');
reset role;
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');

-- ---------------- 나누는 수 ----------------
select pg_temp.check('1 topic: 30', pg_temp.split('{travel}') = '{"travel":30,"n":30}');
select pg_temp.check('2 topics: 15 15', pg_temp.split('{travel,exam}') = '{"travel":15,"exam":15,"n":30}');
select pg_temp.check('3 topics: 10 10 10', pg_temp.split('{daily,work,media}') = '{"daily":10,"work":10,"media":10,"n":30}');
select pg_temp.check('4 topics: 8 8 7 7, earlier topics first', pg_temp.split('{exam,media,travel,daily}') = '{"daily":8,"travel":8,"media":7,"exam":7,"n":30}');
select pg_temp.check('5 topics: 6 each', pg_temp.split('{daily,travel,work,media,exam}') = '{"daily":6,"travel":6,"work":6,"media":6,"exam":6,"n":30}');
select pg_temp.check('no topic: general', pg_temp.split(null) = '{"general":30,"n":30}' and pg_temp.split('{}') = '{"general":30,"n":30}');

-- ---------------- 다시 부르기, 오류 ----------------
select pg_temp.expect_fail('unknown topic', $$select public.add_deck('xx', 'A1', array['daily','nope'])$$, 'deck_not_found');
select pg_temp.expect_fail('topic missing at this level', $$select public.add_deck('xx', 'A2', array['daily'])$$, 'deck_not_found');
select pg_temp.expect_fail('null inside the topics', $$select public.add_deck('xx', 'A1', array['daily',null])$$, 'deck_not_found');
select pg_temp.check('nothing added by failed calls', not exists (select 1 from public.expressions where lang = 'xx'));
select pg_temp.check('add travel+daily', public.add_deck('xx', 'A1', '{travel,daily}') = 30);
select pg_temp.check('same topics in another order, repeated: adds nothing', public.add_deck('xx', 'A1', '{daily,travel,daily}') = 0);
select pg_temp.check('today has both topics', (select count(*) = 10 and count(distinct split_part(e.text, '-', 1)) = 2
  from public.cards c join public.senses s on s.id = c.sense_id join public.expressions e on e.id = s.expression_id
 where e.lang = 'xx' and c.due <= now()));
select pg_temp.check('topic list: general first, counts', (select
    jsonb_path_query_array(l, '$[*].topic') = '["general","daily","travel","work","media","exam"]'
    and jsonb_path_query_array(l, '$[*].have') = '[0,15,15,0,0,0]'
    and jsonb_path_query_array(l, '$[*].total') = '[30,30,30,30,30,30]'
  from public.list_topic_decks('xx', 'A1') l));
select pg_temp.check('rest of one topic', public.add_deck('xx', 'A1', '{daily}') = 15);

-- ---------------- 기본 덱 화면: 이미 있는 표현은 빼고 30개까지 ----------------
-- 지금 daily 30, travel 15
select pg_temp.check('skip owned: travel 15 + work 15', public.add_deck('xx', 'A1', '{daily,travel,work}', true) = 30);
select pg_temp.check('skip owned: alternates the topics that are left', (select jsonb_path_query_array(l, '$[*].have') = '[0,30,30,15,0,0]'
  from public.list_topic_decks('xx', 'A1') l));
select pg_temp.check('skip owned: fewer than 30 left', public.add_deck('xx', 'A1', '{daily,travel,work}', true) = 15);
select pg_temp.check('skip owned: nothing left', public.add_deck('xx', 'A1', '{daily,travel,work}', true) = 0);

-- ---------------- 옛 앱 ----------------
select pg_temp.check('list_decks counts general only', public.list_decks('xx') =
  '[{"level":"A1","total":30,"have":0,"preview":["general-0","general-1","general-2","general-3"]},{"level":"A2","total":30,"have":0,"preview":["a2-0","a2-1","a2-2","a2-3"]}]');
select pg_temp.check('two named arguments still work', public.add_deck(p_lang => 'xx', p_level => 'A2') = 30);
reset role;

select pg_temp.check('article: l'' joins, la keeps the space', (select array_agg(q.prompt ->> 'front' order by e.text)
    from public.quiz_items q join public.senses s on s.id = q.sense_id join public.expressions e on e.id = s.expression_id
   where e.text in ('daily-0', 'daily-1') and q.type = 'flashcard') = array['l''daily-0', 'la daily-1']);
-- ---------------- 요미가나 ----------------
select pg_temp.check('no furigana in the deck: no key in the items', not exists (select 1 from public.quiz_items where prompt ? 'furigana'));
delete from public.expressions where lang = 'xx';
update public.deck_cards set sentences = jsonb_set(jsonb_set(sentences, '{0,furigana}', '[{"text":"水","reading":"みず"},{"text":"___"}]'),
    '{0,furigana_full}', '[{"text":"水","reading":"みず"},{"text":"x"}]')
 where lang = 'xx' and level = 'A2' and position = 0;
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.check('add the deck with furigana', public.add_deck('xx', 'A2') = 30);
reset role;
select pg_temp.check('furigana goes to the flashcard and the saved cloze only', (select jsonb_object_agg(q.type, q.prompt -> 'furigana' -> 1 ->> 'text')
    from public.quiz_items q where q.prompt ? 'furigana') = '{"flashcard":"x","cloze_saved":"___"}');
-- ---------------- 번역에서 굵게 할 자리 ----------------
select pg_temp.check('no translation marks in the deck: no key in the items', not exists (select 1 from public.quiz_items where prompt ? 'translation_marks'));
delete from public.expressions where lang = 'xx';
update public.deck_cards set sentences = jsonb_set(jsonb_set(sentences, '{0,translation_marks}', '[[0,1]]'), '{2,translation_marks}', '[[0,2]]')
 where lang = 'xx' and level = 'A2' and position = 0;
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.check('add the deck with translation marks', public.add_deck('xx', 'A2') = 30);
reset role;
select pg_temp.check('each cloze keeps the marks of its own sentence', (select jsonb_object_agg(q.prompt ->> 'sentence', q.prompt -> 'translation_marks')
    from public.quiz_items q where q.prompt ? 'translation_marks') = '{"a1 ___ b":[[0,1]],"a3 ___ b":[[0,2]]}');
select pg_temp.check('event keeps the topics in fixed order', (select count(*) from public.events
   where name = 'deck_added' and props ->> 'level' = 'A1' and props -> 'topics' = '["daily","travel"]') = 2);
select pg_temp.check('event for general has no topics', (select props -> 'topics' from public.events
   where name = 'deck_added' and props ->> 'level' = 'A2' order by id desc limit 1) = '[]');
\o
\echo 'v9 deck topics ok'
rollback;
