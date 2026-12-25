-- 태그(tags, expression_tags, save_tag, set_expression_tags, apply_auto_tags, add_deck의 태그) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v11_tags.sql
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
-- 표현의 태그: '이름:source'를 이름순으로
create function pg_temp.tags_of(p_text text) returns text language sql as $$
  select coalesce(string_agg(coalesce(t.key, t.name) || ':' || et.source, ',' order by coalesce(t.key, t.name)), '')
    from public.expression_tags et join public.tags t on t.id = et.tag_id join public.expressions e on e.id = et.expression_id where e.text = p_text $$;
create function pg_temp.tag(p text) returns uuid language sql as $$ select id from public.tags where key = p or name = p order by key nulls last limit 1 $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.expressions (id, user_id, lang, text) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'deadline'),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'ngl'),
  ('11111111-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'make'),
  ('22222222-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002', 'en', 'other');

select pg_temp.check('7 built-in tags', (select string_agg(key, ',' order by position) from public.tags where user_id is null) = 'daily,travel,work,media,news,slang,deck');
select pg_temp.check('new expressions wait for auto tags', (select bool_and(auto_tagged_at is null) from public.expressions where lang = 'en' and text in ('deadline', 'ngl', 'make')));

-- ---------------- 자동 태그 ----------------
set local role service_role;
select public.apply_auto_tags('aaaaaaaa-0000-0000-0000-000000000001', '[
  {"expression_id":"11111111-0000-0000-0000-000000000001","keys":["work"]},
  {"expression_id":"11111111-0000-0000-0000-000000000003","keys":[]},
  {"expression_id":"22222222-0000-0000-0000-000000000001","keys":["work"]}]');
reset role;
select pg_temp.check('auto tag', pg_temp.tags_of('deadline') = 'work:ai');
select pg_temp.check('no tag is a valid answer', pg_temp.tags_of('make') = ''
  and (select auto_tagged_at is not null from public.expressions where text = 'make'));
select pg_temp.check('never on someone else''s expression', pg_temp.tags_of('other') = '');

-- ---------------- 앱 ----------------
set local role anon;
select pg_temp.expect_fail('anon cannot read tags', 'select * from public.tags', 'permission denied');
select pg_temp.expect_fail('anon cannot make tags', $$select public.save_tag('x')$$, 'permission denied');
reset role;
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.expect_fail('app cannot call apply_auto_tags', $$select public.apply_auto_tags('aaaaaaaa-0000-0000-0000-000000000001', '[]')$$, 'permission denied');
select pg_temp.expect_fail('app cannot insert tags directly', $$insert into public.tags (user_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'x')$$, 'permission denied');
select pg_temp.expect_fail('app cannot insert links directly', $$insert into public.expression_tags values ('11111111-0000-0000-0000-000000000001', pg_temp.tag('daily'), 'aaaaaaaa-0000-0000-0000-000000000001', 'user')$$, 'permission denied');
select pg_temp.check('make a tag, spaces cleaned', public.save_tag('  토익   단어 ') = pg_temp.tag('토익 단어'));
select pg_temp.expect_fail('same name', $$select public.save_tag('토익 단어')$$, 'tag_exists');
select pg_temp.expect_fail('built-in name', $$select public.save_tag('여행')$$, 'tag_exists');
select pg_temp.expect_fail('blank name', $$select public.save_tag('  ')$$, 'tag_name_invalid');
select pg_temp.expect_fail('21 characters', $$select public.save_tag(repeat('a', 21))$$, 'tag_name_invalid');
select pg_temp.check('rename', public.save_tag('TOEIC', pg_temp.tag('토익 단어')) = pg_temp.tag('TOEIC'));
select pg_temp.check('change only the case', public.save_tag('Toeic', pg_temp.tag('TOEIC')) = pg_temp.tag('Toeic'));
select pg_temp.expect_fail('cannot rename a built-in tag', $$select public.save_tag('x', pg_temp.tag('travel'))$$, 'tag_not_found');

select public.set_expression_tags('11111111-0000-0000-0000-000000000001', array[pg_temp.tag('work'), pg_temp.tag('Toeic'), pg_temp.tag('Toeic')]);
select pg_temp.check('kept tag keeps its source', pg_temp.tags_of('deadline') = 'Toeic:user,work:ai');
select public.set_expression_tags('11111111-0000-0000-0000-000000000001', array[pg_temp.tag('Toeic')]);
select pg_temp.check('remove one', pg_temp.tags_of('deadline') = 'Toeic:user');
select public.set_expression_tags('11111111-0000-0000-0000-000000000002', '{}');
select pg_temp.expect_fail('someone else''s expression', $$select public.set_expression_tags('22222222-0000-0000-0000-000000000001', '{}')$$, 'expression_not_found');
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.check('others see only the built-in tags', (select count(*) from public.tags) = 7 and not exists (select 1 from public.expression_tags));
reset role;
select set_config('test.toeic', pg_temp.tag('Toeic')::text, true);
set local role authenticated;
select pg_temp.expect_fail('someone else''s tag', $$select public.set_expression_tags('22222222-0000-0000-0000-000000000001', array[current_setting('test.toeic')::uuid])$$, 'tag_not_found');
delete from public.tags;
reset role;
select pg_temp.check('cannot delete built-in or others'' tags', (select count(*) from public.tags) = 8);

-- 뗀 태그와 사용자가 먼저 정한 표현에는 AI가 다시 붙이지 않는다
set local role service_role;
select public.apply_auto_tags('aaaaaaaa-0000-0000-0000-000000000001', '[
  {"expression_id":"11111111-0000-0000-0000-000000000001","keys":["work"]},
  {"expression_id":"11111111-0000-0000-0000-000000000002","keys":["slang"]}]');
reset role;
select pg_temp.check('removed tag does not come back', pg_temp.tags_of('deadline') = 'Toeic:user');
select pg_temp.check('user decided first', pg_temp.tags_of('ngl') = '');

set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
delete from public.tags where name = 'Toeic';
select pg_temp.check('deleting a tag keeps the expression', pg_temp.tags_of('deadline') = '' and exists (select 1 from public.expressions where text = 'deadline'));
select public.save_tag('t' || i) from generate_series(1, 30) i;
select pg_temp.expect_fail('30 tags at most', $$select public.save_tag('t31')$$, 'tag_limit');
reset role;

-- ---------------- 기본 덱 ----------------
insert into public.deck_cards (lang, level, topic, position, expression, meaning, pos, kind, grammar, sentences, compose, tags)
select 'xx', 'A1', tp, i, tp || '-' || i, '뜻', 'noun', 'word', '{}', '[{"sentence":"a ___","answer":"b","accepted":["b"],"translation":"번역"}]', '{"prompt":"p","model_answer":"m"}',
       case when tp = 'media' and i = 0 then '{news,slang}'::text[] else '{}' end
  from unnest(array['daily', 'travel', 'work', 'media']) tp, generate_series(0, 1) i;
select pg_temp.expect_fail('deck tags must be built-in topics', $$update public.deck_cards set tags = '{deck}' where lang = 'xx'$$, 'violates check');
set local role authenticated;
select pg_temp.check('add decks', public.add_deck('xx', 'A1') = 8);
select pg_temp.check('tags come from the card, not the topic', pg_temp.tags_of('media-0') = 'deck:deck,news:deck,slang:deck' and pg_temp.tags_of('travel-0') = 'deck:deck');
select pg_temp.check('AI skips deck expressions', not exists (select 1 from public.expressions where lang = 'xx' and auto_tagged_at is null));
select pg_temp.expect_fail('cannot attach the deck tag', $$select public.set_expression_tags('11111111-0000-0000-0000-000000000001', array[pg_temp.tag('deck')])$$, 'tag_not_allowed');
select public.set_expression_tags((select id from public.expressions where text = 'media-0'), array[pg_temp.tag('deck'), pg_temp.tag('news')]);
select pg_temp.check('can keep the deck tag', pg_temp.tags_of('media-0') = 'deck:deck,news:deck');
select public.set_expression_tags((select id from public.expressions where text = 'work-0'), '{}');
select pg_temp.check('can remove the deck tag', pg_temp.tags_of('work-0') = '');
reset role;
insert into public.contexts (sense_id, user_id, sentence, source)
select s.id, s.user_id, 'x', case when e.text = 'daily-0' then 'manual' else 'share_text' end
  from public.senses s join public.expressions e on e.id = s.expression_id where e.text in ('daily-0', 'media-0');
select pg_temp.check('saving it from another text removes only the deck tag', pg_temp.tags_of('media-0') = 'news:deck');
select pg_temp.check('adding a sense by hand keeps it', pg_temp.tags_of('daily-0') = 'deck:deck');

delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.check('gone with the account', (select count(*) from public.tags) = 7 and not exists (select 1 from public.expression_tags));
\o
\echo 'v11 tags ok'
rollback;
