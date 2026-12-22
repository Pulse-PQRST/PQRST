-- 주 단위 코호트 리텐션 (Cycle 3)
--   가입한 주(월요일 시작, Asia/Seoul)로 묶고, 가입한 주를 0주차로 세어 주마다 돌아온 사람 수를 낸다.
--   active = 활동(user_activity_days), quiz = 퀴즈 세션 완료. 아직 안 온 주는 행이 없고, 진행 중인 주는 is_complete = false
--   하루 단위 retention_cohort는 그대로 둔다 (관리자 웹이 읽음)
create or replace view admin.retention_weekly as
with u as (
  select p.id, date_trunc('week', p.created_at at time zone 'Asia/Seoul')::date as cohort_week
    from public.profiles p
   where p.id not in (select user_id from admin.excluded_users)
), this_week as (
  select date_trunc('week', now() at time zone 'Asia/Seoul')::date as d
), grid as (
  select c.cohort_week, c.users, w.d::date as week_start, ((w.d::date - c.cohort_week) / 7)::integer as week_no
    from (select cohort_week, count(*) as users from u group by 1) c
   cross join this_week t
   cross join lateral generate_series(c.cohort_week::timestamp, t.d::timestamp, interval '7 days') as w(d)
), act as (
  select u.cohort_week, date_trunc('week', a.day::timestamp)::date as week_start, count(distinct u.id) as n
    from u join admin.user_activity_days a on a.user_id = u.id
   group by 1, 2
), quiz as (
  select u.cohort_week, date_trunc('week', q.local_date::timestamp)::date as week_start, count(distinct u.id) as n
    from u join public.quiz_sessions q on q.user_id = u.id and q.completed_at is not null
   group by 1, 2
)
select g.cohort_week, g.week_no, g.week_start, g.users,
       coalesce(a.n, 0) as active_users,
       coalesce(q.n, 0) as quiz_users,
       round(coalesce(a.n, 0)::numeric / g.users, 3) as active_rate,
       round(coalesce(q.n, 0)::numeric / g.users, 3) as quiz_rate,
       g.week_start < t.d as is_complete
  from grid g
 cross join this_week t
  left join act a using (cohort_week, week_start)
  left join quiz q using (cohort_week, week_start);

grant select on admin.retention_weekly to service_role;
revoke all on admin.retention_weekly from public, anon, authenticated;
