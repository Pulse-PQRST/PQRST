-- 검토에서 태그(candidates.tags, confirm_with_tags) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v14_review_tags.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;
create function pg_temp.expect_fail(label text, stmt text, want text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm not like '%' || want || '%' then raise exception 'FAIL  % — got %', label, sqlerrm; end if;
    raise notice 'ok    %  (%)', label, sqlerrm; return;
  end;
  raise exception 'FAIL  % — should have errored', label;
end $$;
-- 표현의 태그: '이름:source'를 이름순으로
create function pg_temp.tags_of(p_text text) returns text language sql as $$
  select coalesce(string_agg(coalesce(t.key, t.name) || ':' || et.source, ',' order by coalesce(t.key, t.name)), '')
    from public.expression_tags et join public.tags t on t.id = et.tag_id join public.expressions e on e.id = et.expression_id where e.text = p_text $$;
create function pg_temp.done(p_text text) returns boolean language sql as $$
  select auto_tagged_at is not null from public.expressions where text = p_text $$;
-- 표현 하나 저장
create function pg_temp.save(p_text text, p_meaning text, p_tags jsonb) returns text language sql as $$
  select public.confirm_with_tags('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object(
    'capture_id', 'cccccccc-0000-0000-0000-000000000001', 'lang', 'en', 'source', 'share_text',
    'items', jsonb_build_array(jsonb_build_object('expression', p_text, 'tags', p_tags,
      'senses', jsonb_build_array(jsonb_build_object('meaning', p_meaning)))))) -> 'items' -> 0 ->> 'outcome' $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');
insert into public.captures (id, user_id, lang, source, raw_text, status)
values ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'share_text', 'x', 'done');
insert into public.tags (id, user_id, name) values
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '시험'),
  ('dddddddd-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', '남의 태그');
insert into public.candidates (capture_id, user_id, position, expression, senses, tags)
values ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 'deadline', '[]', '{work}');

set local role service_role;
select pg_temp.check('new expression', pg_temp.save('deadline', '마감',
  '[{"ref":"work","source":"ai"},{"ref":"dddddddd-0000-0000-0000-000000000001","source":"user"}]') = 'new');
select pg_temp.save('make', '만들다', '[]');
select pg_temp.save('later', '나중에', 'null');
select pg_temp.save('guess', '추측하다', '[{"ref":"deck","source":"user"},{"ref":"dddddddd-0000-0000-0000-000000000002","source":"user"},
  {"ref":"dddddddd-0000-0000-0000-00000000000f","source":"user"},{"ref":"nope","source":"user"},{"ref":"daily","source":"user"}]');
reset role;
select pg_temp.check('suggested and own tags are attached at once', pg_temp.tags_of('deadline') = 'work:ai,시험:user' and pg_temp.done('deadline'));
select pg_temp.check('no tags is final', pg_temp.tags_of('make') = '' and pg_temp.done('make'));
select pg_temp.check('no suggestion waits for auto tags', pg_temp.tags_of('later') = '' and not pg_temp.done('later'));
select pg_temp.check('deck, others'' and deleted tags are skipped', pg_temp.tags_of('guess') = 'daily:user');

set local role service_role;
select public.apply_auto_tags('aaaaaaaa-0000-0000-0000-000000000001',
  (select jsonb_agg(jsonb_build_object('expression_id', id, 'keys', '["news"]'::jsonb)) from public.expressions where text in ('make', 'later')));
reset role;
select pg_temp.check('AI does not tag again after review', pg_temp.tags_of('make') = '' and pg_temp.tags_of('later') = 'news:ai');

-- 이미 저장한 표현
set local role service_role;
select pg_temp.check('existing expression', pg_temp.save('deadline', '기한', '[{"ref":"media","source":"ai"},{"ref":"travel","source":"user"}]') = 'new_sense');
reset role;
select pg_temp.check('existing: only the user''s are added, none removed', pg_temp.tags_of('deadline') = 'travel:user,work:ai,시험:user');
set local role service_role;
select pg_temp.save('deadline', '최종 기한', '[]');
reset role;
select pg_temp.check('existing: removing the suggestion keeps the tags', pg_temp.tags_of('deadline') = 'travel:user,work:ai,시험:user');

-- 권한
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select pg_temp.check('app reads the suggestion', (select tags from public.candidates where expression = 'deadline') = '{work}');
select pg_temp.expect_fail('app cannot call confirm_with_tags',
  $$select public.confirm_with_tags('aaaaaaaa-0000-0000-0000-000000000001', '{}')$$, 'permission denied');
reset role;
rollback;
