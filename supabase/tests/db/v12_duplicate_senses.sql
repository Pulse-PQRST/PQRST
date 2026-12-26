-- 같은 뜻을 두 번 넣지 않기 (meaning_parts, add_sense) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v12_duplicate_senses.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;
create function pg_temp.refused(p_expr uuid, p_meaning text) returns boolean language plpgsql as $$
begin
  perform public.add_sense(p_expr, p_meaning);
  return false;
exception when unique_violation then return sqlerrm = 'sense_exists';
end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.expressions (id, user_id, lang, text) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'give up'),
  ('11111111-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'quit');

-- TS meaningParts(confirm.test.ts)와 같은 예
select pg_temp.check('parts', public.meaning_parts(' 포기하다 , 그만두다') = array['포기하다', '그만두다']);
select pg_temp.check('parts: middle dot', public.meaning_parts('강둑·강가') = array['강둑', '강가']);
select pg_temp.check('parts: not inside parentheses', public.meaning_parts('과일(사과, 배), 열매') = array['과일(사과, 배)', '열매']);
select pg_temp.check('parts: full-width comma', public.meaning_parts('강둑，강가') = array['강둑', '강가']);
select pg_temp.check('parts: empty', public.meaning_parts('') = '{}');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
select public.add_sense('11111111-0000-0000-0000-000000000001', '포기하다');
select pg_temp.check('same meaning refused', pg_temp.refused('11111111-0000-0000-0000-000000000001', ' 포기하다 '));
select pg_temp.check('one shared gloss refused', pg_temp.refused('11111111-0000-0000-0000-000000000001', '그만두다, 포기하다'));
select pg_temp.check('nothing left behind', (select count(*) from public.senses where expression_id = '11111111-0000-0000-0000-000000000001') = 1
  and (select count(*) from public.cards) = 1);
select pg_temp.check('another meaning added', not pg_temp.refused('11111111-0000-0000-0000-000000000001', '그만두다'));
select pg_temp.check('same meaning on another expression', not pg_temp.refused('11111111-0000-0000-0000-000000000002', '그만두다'));
update public.senses set deleted_at = now() where expression_id = '11111111-0000-0000-0000-000000000001' and meaning = '포기하다';
select pg_temp.check('a deleted meaning can be added again', not pg_temp.refused('11111111-0000-0000-0000-000000000001', '포기하다'));
reset role;

\o
select 'v12: all checks passed' as result;
rollback;
