-- review_due (MCP get_today_review) 테스트. 실패하면 psql이 0이 아닌 코드로 끝나고, 전부 rollback한다.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/mcp.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;

create function pg_temp.expect_fail(label text, stmt text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok    %  (%)', label, sqlerrm;
    return;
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

grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'),
  ('bbbbbbbb-0000-0000-0000-000000000002');
update public.profiles set target_lang = 'es', level = 'B1';

-- A: es 2개 due(1개는 삭제된 뜻), es 1개 내일, ja 1개 due / B: es 1개 due
insert into public.expressions (id, user_id, lang, text, base_form) values
  ('e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'quedé en blanco', 'quedarse en blanco'),
  ('e0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'hoja', null),
  ('e0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'examen', null),
  ('e0000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'ja', '上手', null),
  ('e0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', 'es', 'gato', null);
insert into public.senses (id, expression_id, user_id, meaning, reading, deleted_at) values
  ('50000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '머리가 하얘지다', null, null),
  ('50000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', '종이', null, now()),
  ('50000000-0000-0000-0000-000000000003', 'e0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', '시험', null, null),
  ('50000000-0000-0000-0000-000000000004', 'e0000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', '잘함', 'じょうず', null),
  ('50000000-0000-0000-0000-00000000000b', 'e0000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', '고양이', null, null);
insert into public.contexts (sense_id, user_id, source, sentence, translation, saved_at) values
  ('50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'share_text', 'Me quedé en blanco.', '머리가 하얘졌다.', now() - interval '2 day'),
  ('50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'llm_import', 'Ayer me quedé en blanco.', '어제 머리가 하얘졌다.', now() - interval '1 day');
insert into public.cards (sense_id, user_id, due) values
  ('50000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', now() - interval '1 hour'),
  ('50000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', now() - interval '2 hour'),
  ('50000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', now() + interval '1 day'),
  ('50000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', now() - interval '3 hour'),
  ('50000000-0000-0000-0000-00000000000b', 'bbbbbbbb-0000-0000-0000-000000000002', now() - interval '1 hour');

-- ---------------- 권한 ----------------
set local role anon;
select pg_temp.expect_fail('anon cannot call review_due', $q$select public.review_due()$q$);
reset role;

-- ---------------- 기본 언어 (target_lang) ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.review_due() as r \gset
reset role;
select pg_temp.check('default lang = target_lang (es)', (:'r'::jsonb ->> 'lang') = 'es');
select pg_temp.check('es: only due, not deleted, own → 1 item',
  jsonb_array_length(:'r'::jsonb -> 'items') = 1 and (:'r'::jsonb ->> 'due_total')::int = 1);
select pg_temp.check('item uses base_form and latest context',
  (:'r'::jsonb -> 'items' -> 0 ->> 'expression') = 'quedarse en blanco'
  and (:'r'::jsonb -> 'items' -> 0 ->> 'context') = 'Ayer me quedé en blanco.'
  and (:'r'::jsonb -> 'items' -> 0 ->> 'context_translation') = '어제 머리가 하얘졌다.');
select pg_temp.check('due_by_lang counts every language', (:'r'::jsonb -> 'due_by_lang') = '{"es": 1, "ja": 1}'::jsonb);

-- ---------------- 언어 지정 ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select public.review_due('ja', 5) as rj \gset
select public.review_due('zh') as rz \gset
reset role;
select pg_temp.check('ja: reading included',
  (:'rj'::jsonb ->> 'lang') = 'ja' and (:'rj'::jsonb -> 'items' -> 0 ->> 'reading') = 'じょうず');
select pg_temp.check('language with nothing due → empty items',
  (:'rz'::jsonb -> 'items') = '[]'::jsonb and (:'rz'::jsonb ->> 'due_total')::int = 0);

-- ---------------- 읽기만 (카드를 바꾸지 않음) ----------------
select pg_temp.check('review_due does not touch cards',
  (select count(*) from public.cards where last_review is not null) = 0);

rollback;
