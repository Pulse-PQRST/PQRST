-- 배포 때마다 도는 스모크 테스트(scripts/smoke-capture.sh)의 익명 계정을 통계에서 뺀다. 가입할 때 user_metadata.smoke = true로 표시한다.
-- 컬럼과 순서는 그대로다. reason에 'smoke'가 하나 늘어난다. stats_exclude_dev를 꺼도 빠진다.
-- 지난 배포에서 만든 계정에도 표시가 있어서 지난 통계도 같이 고쳐진다.
create or replace view admin.excluded_users as
select u.id as user_id, 'dev'::text as reason
  from auth.users u
 where u.email is not null
   and coalesce(u.raw_app_meta_data ->> 'email_linked', '') <> 'true'
   and coalesce((select s.value = 'true'::jsonb from public.app_settings s where s.key = 'stats_exclude_dev'), true)
union
select u.id, 'smoke'
  from auth.users u
 where u.email is null and u.raw_user_meta_data ->> 'smoke' = 'true'
union
select x.id::uuid, 'manual'
  from public.app_settings s
 cross join lateral jsonb_array_elements_text(case when jsonb_typeof(s.value) = 'array' then s.value else '[]'::jsonb end) as x(id)
 where s.key = 'stats_excluded_user_ids'
   and x.id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
