-- 재검토에서 찾은 날짜 문제 (docs/bugfix-plan.md PR 10)
--   기기 날짜가 며칠 틀리면 그 날짜로 연속학습이 늘고, 하루 덱(서버 날짜)과 기록(기기 날짜)이 어긋나 끝낸 카드가 계속 나왔다
-- 문서: docs/schema.md §4

-- 앱이 만드는 세션의 날짜를 하루 덱과 같은 규칙(study_date)으로 맞춘다. 서버의 오늘과 하루까지만 다를 수 있다
create function public.quiz_session_date()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    new.local_date := public.study_date((select p.timezone from public.profiles p where p.id = new.user_id), new.local_date);
  end if;
  return new;
end;
$$;
revoke execute on function public.quiz_session_date() from public, anon;
create trigger quiz_session_date before insert on public.quiz_sessions
  for each row execute function public.quiz_session_date();

-- 앞선 날짜뿐 아니라 이틀 넘게 지난 날짜도 목표 달성에 쓰지 않는다
create or replace function public.mark_study_day(p_user uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.profiles;
  v_today date;
begin
  select * into v_p from public.profiles where id = p_user for update;
  v_today := public.study_date(v_p.timezone, null);
  -- 이미 채운 날이거나, 서버의 오늘과 하루 넘게 다른 날짜면 그대로
  if v_p.id is null or p_date is null or v_p.last_study_date >= p_date
     or p_date not between v_today - 1 and v_today + 1 then
    return;
  end if;
  if (select g.goal_met from public.study_goal(p_user, p_date) g) then
    update public.profiles set
      streak_days = case when v_p.last_study_date = p_date - 1 then streak_days + 1 else 1 end,
      last_study_date = p_date
    where id = p_user;
  end if;
end;
$$;

-- 세션 날짜가 아주 먼 미래면 주를 계산하지 못해 view 전체가 열리지 않았다
create or replace view admin.retention_weekly as
with u as (
  select p.id, date_trunc('week', p.created_at at time zone 'Asia/Seoul')::date as cohort_week
    from public.profiles p
   where p.id not in (select user_id from admin.excluded_users)
     and p.created_at between '2020-01-01' and now()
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
     and q.local_date between '2020-01-01' and current_date + 1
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
