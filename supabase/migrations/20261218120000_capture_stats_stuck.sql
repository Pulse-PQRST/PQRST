-- admin.capture_stats의 stuck(분석이 멈춘 캡처)을 앱과 같은 기준으로 센다.
-- 기준은 만든 시각(created_at)이 아니라 마지막 분석 시작 시각(captures.analysis_started_at, v4)이다.
-- 그래서 오래전에 만든 캡처를 다시 시도하거나 영역을 다시 지정해도 바로 멈춤으로 잡히지 않는다.
-- 컬럼과 순서는 admin_views_v2 그대로라 관리자 웹 쿼리에는 영향이 없다.
create or replace view admin.capture_stats as
select (created_at at time zone 'Asia/Seoul')::date as day, source, lang,
       count(*) as total,
       count(*) filter (where status = 'done') as done,
       count(*) filter (where status = 'failed') as failed,
       count(*) filter (where status = 'duplicate') as duplicate,
       count(*) filter (where status = 'analyzing' and analysis_started_at < now() - interval '2 minutes') as stuck,
       round(percentile_cont(0.5) within group (order by extract(epoch from analyzed_at - created_at))
             filter (where analyzed_at is not null)::numeric, 1) as p50_secs,
       round(percentile_cont(0.95) within group (order by extract(epoch from analyzed_at - created_at))
             filter (where analyzed_at is not null)::numeric, 1) as p95_secs
  from public.captures
 where user_id not in (select user_id from admin.excluded_users)
 group by 1, 2, 3;
