-- 이메일을 연결한 실제 사용자는 통계에서 빼지 않는다.
-- 지금까지는 '이메일이 있는 계정 = 개발 계정'으로 보고 통계에서 뺐다. 이제 익명 사용자도 설정에서 이메일을 연결할 수 있어서
-- (/link-email, app_metadata.email_linked = true) 그런 계정은 개발 계정으로 치지 않는다.
-- 컬럼과 순서는 admin_views_v2 그대로라 관리자 웹 쿼리에는 영향이 없다.
create or replace view admin.excluded_users as
select u.id as user_id, 'dev'::text as reason
  from auth.users u
 where u.email is not null
   and coalesce(u.raw_app_meta_data ->> 'email_linked', '') <> 'true'
   and coalesce((select s.value = 'true'::jsonb from public.app_settings s where s.key = 'stats_exclude_dev'), true)
union
select x.id::uuid, 'manual'
  from public.app_settings s
 cross join lateral jsonb_array_elements_text(case when jsonb_typeof(s.value) = 'array' then s.value else '[]'::jsonb end) as x(id)
 where s.key = 'stats_excluded_user_ids'
   and x.id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

-- /link-email이 연결 전에 쓴다: 이 이메일을 이미 쓰는 계정이 있는지 (Auth Admin API는 중복일 때 구분되는 오류를 주지 않는다)
create or replace function public.auth_email_taken(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users where lower(email) = lower(btrim(p_email)))
$$;
revoke execute on function public.auth_email_taken(text) from public, anon, authenticated;
grant execute on function public.auth_email_taken(text) to service_role;
