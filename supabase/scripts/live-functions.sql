-- 지금 살아 있는 DB 함수의 정의를 이름 순서로. supabase/live-functions.sql을 만들고 CI가 비교하는 데 쓴다
--   psql "$DB_URL" -qAt -f supabase/scripts/live-functions.sql > supabase/live-functions.sql
select '-- 지금 살아 있는 DB 함수 모음 (읽기용). 고칠 때는 새 마이그레이션을 쓰고 이 파일을 다시 만든다
--   만드는 법: supabase/scripts/live-functions.sql'
union all
select * from (
  select e'\n' || rtrim(pg_get_functiondef(p.oid), e'\n') || ';'
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
   order by p.proname collate "C", pg_get_function_identity_arguments(p.oid) collate "C"
) f;
