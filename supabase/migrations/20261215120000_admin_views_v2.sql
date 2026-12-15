-- =============================================================================
-- 관리자 view v2 (12/15 관리자 통계 검토) — 기존 view는 create or replace(열 추가는 끝에만), 빼는 열이 있으면 drop 후 다시
--   1. 통계 제외: admin.excluded_users — 개발 계정(이메일 로그인, 앱은 개발 계정만 이메일) + 관리자가 고른 사용자
--      app_settings: stats_exclude_dev(bool, 기본 true) · stats_excluded_user_ids(uuid 배열)
--      LLM 비용(llm_cost_daily, daily_overview.llm_cost_usd)은 실제 지출이라 거르지 않음. admin.users·user_timeline은 모두 보임(excluded 열)
--   2. share_funnel 날짜: 공유 시트 이벤트는 확장에 쌓였다가 앱을 열 때 올라감 → created_at 대신 client_ts(7일 안일 때만)
--      + 1-3 고른 문장 수 평균·직접 고친 수
--   3. retention_cohort: H4 D1·D3·D7 '퀴즈 완료'(q1·q3·q7) 추가 — 기존 d1·d3·d7은 활동 기준 그대로
--   4. quiz_sessions_daily: 뜻이 모호한 users_with_resave 뺌 → 재저장은 saves_daily로
--   5. 새 view: saves_daily(저장·재저장·AI 뜻·직접 추가 뜻) · capture_latency_daily(전체 p50/p95) · setting_changes
-- =============================================================================

insert into public.app_settings (key, value) values
  ('stats_exclude_dev', 'true'),          -- 관리자 통계에서 개발 계정(이메일 있는 계정) 빼기
  ('stats_excluded_user_ids', '[]')       -- 관리자 통계에서 뺄 사용자 id (관리자 웹 사용자 상세에서 토글)
on conflict (key) do nothing;

-- 1. 통계에서 뺄 사용자 -----------------------------------------------------------
create or replace view admin.excluded_users as
select u.id as user_id, 'dev'::text as reason
  from auth.users u
 where u.email is not null
   and coalesce((select s.value = 'true'::jsonb from public.app_settings s where s.key = 'stats_exclude_dev'), true)
union
select x.id::uuid, 'manual'
  from public.app_settings s
 cross join lateral jsonb_array_elements_text(case when jsonb_typeof(s.value) = 'array' then s.value else '[]'::jsonb end) as x(id)
 where s.key = 'stats_excluded_user_ids'
   and x.id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

-- 활동한 날 — 제외 사용자 거름
create or replace view admin.user_activity_days as
select distinct user_id, (created_at at time zone 'Asia/Seoul')::date as day
  from public.events
 where name in ('app_opened', 'share_sent', 'quiz_completed', 'review_confirmed')
   and user_id not in (select user_id from admin.excluded_users)
union
select distinct user_id, (created_at at time zone 'Asia/Seoul')::date
  from public.captures
 where user_id not in (select user_id from admin.excluded_users);

-- 오늘 요약 — 비용만 전체
create or replace view admin.daily_overview as
with days as (
  select generate_series((now() at time zone 'Asia/Seoul')::date - 89, (now() at time zone 'Asia/Seoul')::date, '1 day')::date as day
), ex as (select user_id from admin.excluded_users)
select d.day,
  (select count(*) from public.profiles p where (p.created_at at time zone 'Asia/Seoul')::date = d.day and p.id not in (select user_id from ex)) as new_users,
  (select count(distinct a.user_id) from admin.user_activity_days a where a.day = d.day) as dau,
  (select count(distinct a.user_id) from admin.user_activity_days a where a.day between d.day - 6 and d.day) as wau,
  (select count(*) from public.captures c where (c.created_at at time zone 'Asia/Seoul')::date = d.day and c.user_id not in (select user_id from ex)) as captures,
  (select count(*) from public.captures c where (c.created_at at time zone 'Asia/Seoul')::date = d.day and c.status = 'failed' and c.user_id not in (select user_id from ex)) as captures_failed,
  (select count(*) from public.events e where e.name = 'review_confirmed' and (e.created_at at time zone 'Asia/Seoul')::date = d.day and e.user_id not in (select user_id from ex)) as reviews_confirmed,
  (select count(*) from public.events e where e.name = 'quiz_completed' and (e.created_at at time zone 'Asia/Seoul')::date = d.day and e.user_id not in (select user_id from ex)) as quizzes_completed,
  (select coalesce(sum(l.cost_usd), 0) from public.llm_calls l where (l.created_at at time zone 'Asia/Seoul')::date = d.day) as llm_cost_usd
from days d;

-- 3. 잔존 + 퀴즈 완료 (H4) — 가입 N일 뒤 그날 활동 / 그날 퀴즈 세션 완료
create or replace view admin.retention_cohort as
select (p.created_at at time zone 'Asia/Seoul')::date as cohort_day,
       count(*) as users,
       count(*) filter (where exists (select 1 from admin.user_activity_days a where a.user_id = p.id and a.day = (p.created_at at time zone 'Asia/Seoul')::date + 1)) as d1,
       count(*) filter (where exists (select 1 from admin.user_activity_days a where a.user_id = p.id and a.day = (p.created_at at time zone 'Asia/Seoul')::date + 3)) as d3,
       count(*) filter (where exists (select 1 from admin.user_activity_days a where a.user_id = p.id and a.day = (p.created_at at time zone 'Asia/Seoul')::date + 7)) as d7,
       count(*) filter (where exists (select 1 from public.quiz_sessions q where q.user_id = p.id and q.completed_at is not null and q.local_date = (p.created_at at time zone 'Asia/Seoul')::date + 1)) as q1,
       count(*) filter (where exists (select 1 from public.quiz_sessions q where q.user_id = p.id and q.completed_at is not null and q.local_date = (p.created_at at time zone 'Asia/Seoul')::date + 3)) as q3,
       count(*) filter (where exists (select 1 from public.quiz_sessions q where q.user_id = p.id and q.completed_at is not null and q.local_date = (p.created_at at time zone 'Asia/Seoul')::date + 7)) as q7
  from public.profiles p
 where p.id not in (select user_id from admin.excluded_users)
 group by 1;

create or replace view admin.onboarding_funnel as
select props ->> 'step' as step, props ->> 'action' as action,
       count(*) as events, count(distinct user_id) as users
  from public.events
 where name = 'onboarding_step'
   and user_id not in (select user_id from admin.excluded_users)
 group by 1, 2;

-- 2. 공유 퍼널 — 실제 일어난 날(client_ts, 서버 수신 7일 안·미래 아님일 때만)
create or replace view admin.share_funnel as
select ((case when client_ts between created_at - interval '7 days' and created_at + interval '5 minutes'
              then client_ts else created_at end) at time zone 'Asia/Seoul')::date as day,
       count(*) filter (where name = 'share_opened') as opened,
       count(*) filter (where name = 'share_over_limit') as over_limit,
       count(*) filter (where name = 'share_selection') as selection,
       count(*) filter (where name = 'share_sent') as sent,
       count(*) filter (where name = 'share_cancelled') as cancelled,
       count(*) filter (where name = 'share_failed') as failed,
       count(*) filter (where name = 'app_opened' and props ->> 'from' = 'share') as app_opened_from_share,
       count(*) filter (where name = 'app_opened' and props ->> 'from' = 'notification') as app_opened_from_notification,
       sum((props ->> 'sentences_selected')::numeric) filter (where name = 'share_selection' and props ->> 'sentences_selected' ~ '^\d+$') as selection_sentences_selected,
       sum((props ->> 'sentences_total')::numeric) filter (where name = 'share_selection' and props ->> 'sentences_total' ~ '^\d+$') as selection_sentences_total,
       count(*) filter (where name = 'share_selection' and props ->> 'edited' = 'true') as selection_edited
  from public.events
 where name in ('share_opened', 'share_over_limit', 'share_selection', 'share_sent', 'share_cancelled', 'share_failed', 'app_opened')
   and user_id not in (select user_id from admin.excluded_users)
 group by 1;

create or replace view admin.capture_stats as
select (created_at at time zone 'Asia/Seoul')::date as day, source, lang,
       count(*) as total,
       count(*) filter (where status = 'done') as done,
       count(*) filter (where status = 'failed') as failed,
       count(*) filter (where status = 'duplicate') as duplicate,
       count(*) filter (where status = 'analyzing' and created_at < now() - interval '2 minutes') as stuck,
       round(percentile_cont(0.5) within group (order by extract(epoch from analyzed_at - created_at))
             filter (where analyzed_at is not null)::numeric, 1) as p50_secs,
       round(percentile_cont(0.95) within group (order by extract(epoch from analyzed_at - created_at))
             filter (where analyzed_at is not null)::numeric, 1) as p95_secs
  from public.captures
 where user_id not in (select user_id from admin.excluded_users)
 group by 1, 2, 3;

create or replace view admin.analysis_errors as
select coalesce(error, '(none)') as error, count(*) as n, max(created_at) as last_at
  from public.captures
 where status = 'failed'
   and user_id not in (select user_id from admin.excluded_users)
 group by 1;

create or replace view admin.review_quality as
select (k.created_at at time zone 'Asia/Seoul')::date as day,
       count(*) as candidates,
       count(*) filter (where k.state = 'saved') as saved,
       count(*) filter (where k.state = 'discarded') as discarded,
       count(*) filter (where k.state = 'pending') as pending,
       count(*) filter (where k.state = 'saved' and k.edited) as saved_edited,
       count(*) filter (where k.origin = 'manual') as manual,
       count(*) filter (where k.recommended) as recommended,
       count(*) filter (where k.is_easy) as easy,
       count(*) filter (where k.is_easy and k.state = 'saved') as easy_saved
  from public.candidates k
 where k.user_id not in (select user_id from admin.excluded_users)
 group by 1;

create or replace view admin.sense_edits as
select (created_at at time zone 'Asia/Seoul')::date as day, props ->> 'where' as where_, count(*) as n
  from public.events
 where name = 'sense_edited'
   and user_id not in (select user_id from admin.excluded_users)
 group by 1, 2;

create or replace view admin.quiz_stats as
select qi.type,
       count(*) as answered,
       round(avg(rl.is_correct::int) filter (where rl.is_correct is not null), 3) as accuracy,
       round(avg(rl.latency_ms))::integer as avg_latency_ms,
       count(*) filter (where rl.judged_by = 'rule') as judged_rule,
       count(*) filter (where rl.judged_by = 'llm') as judged_llm,
       count(*) filter (where rl.judged_by = 'self') as judged_self
  from public.review_logs rl
  join public.quiz_items qi on qi.id = rl.quiz_item_id
 where rl.user_id not in (select user_id from admin.excluded_users)
 group by 1;

create or replace view admin.card_states as
select c.state, count(*) as cards,
       count(*) filter (where c.due <= now()) as due_now
  from public.cards c
  join public.senses s on s.id = c.sense_id and s.deleted_at is null
  join public.expressions e on e.id = s.expression_id and e.deleted_at is null
 where c.user_id not in (select user_id from admin.excluded_users)
 group by 1;

-- 4. 세션 — users_with_resave 뺌 (열을 빼서 drop)
drop view admin.quiz_sessions_daily;
create view admin.quiz_sessions_daily as
select local_date as day,
       count(*) as started,
       count(*) filter (where completed_at is not null) as completed,
       round(avg(seen_count) filter (where completed_at is not null), 1) as avg_seen,
       count(distinct user_id) filter (where completed_at is not null) as users_completed
  from public.quiz_sessions
 where user_id not in (select user_id from admin.excluded_users)
 group by 1;

create or replace view admin.notification_settings as
select count(*) as users,
       count(*) filter (where (notification_settings ->> 'enabled')::boolean) as enabled,
       count(*) filter (where (notification_settings ->> 'auto_time')::boolean) as auto_time,
       count(*) filter (where jsonb_array_length(coalesce(notification_settings -> 'times', '[]')) > 0) as custom_times,
       count(*) filter (where jsonb_typeof(notification_settings -> 'quiet') = 'array') as quiet_set,
       count(*) filter (where (notification_settings ->> 'skipped')::boolean) as skipped
  from public.profiles
 where onboarded_at is not null
   and id not in (select user_id from admin.excluded_users);

create or replace view admin.content_levels as
with lv as (select unnest(array['A1','A2','B1','B2','C1','C2']) as code, generate_series(1, 6) as n)
select e.lang, s.cefr_level,
       count(*) as senses,
       count(*) filter (where cl.n < ul_lv.n) as easier,
       count(*) filter (where cl.n = ul_lv.n) as same,
       count(*) filter (where cl.n > ul_lv.n) as harder
  from public.senses s
  join public.expressions e on e.id = s.expression_id and e.deleted_at is null
  left join public.user_languages ul on ul.user_id = s.user_id and ul.lang = e.lang
  left join lv cl on cl.code = s.cefr_level
  left join lv ul_lv on ul_lv.code = ul.level
 where s.deleted_at is null
   and s.user_id not in (select user_id from admin.excluded_users)
 group by 1, 2;

create or replace view admin.top_expressions as
select e.lang, e.norm_key, count(distinct e.user_id) as users, count(*) as saves
  from public.expressions e
 where e.deleted_at is null
   and e.user_id not in (select user_id from admin.excluded_users)
 group by 1, 2;

create or replace view admin.level_changes as
select (created_at at time zone 'Asia/Seoul')::date as day, props ->> 'lang' as lang,
       props ->> 'reason' as reason, props ->> 'from' as from_level, props ->> 'to' as to_level, count(*) as n
  from public.events
 where name = 'level_changed'
   and user_id not in (select user_id from admin.excluded_users)
 group by 1, 2, 3, 4, 5;

-- 사용자 목록 — 모두 보이고 excluded 열로 표시 (끝에 추가)
create or replace view admin.users as
select p.id as user_id, p.created_at, p.onboarded_at, u.is_anonymous, u.email, p.target_lang,
       (select string_agg(ul.lang || ':' || ul.level || case when ul.level_auto then '(auto)' else '' end, ' ' order by ul.position)
          from public.user_languages ul where ul.user_id = p.id) as languages,
       p.auto_save, p.quiz_size, p.streak_days, p.last_study_date,
       (select count(*) from public.captures c where c.user_id = p.id) as captures,
       (select count(*) from public.expressions e where e.user_id = p.id and e.deleted_at is null) as expressions,
       (select count(*) from public.review_logs r where r.user_id = p.id and r.judged_by <> 'resave') as reviews,
       (select max(a.day) from (
          select (created_at at time zone 'Asia/Seoul')::date as day from public.events
           where user_id = p.id and name in ('app_opened', 'share_sent', 'quiz_completed', 'review_confirmed')
          union all
          select (created_at at time zone 'Asia/Seoul')::date from public.captures where user_id = p.id) a) as last_active,
       (select coalesce(sum(l.cost_usd), 0) from public.llm_calls l where l.user_id = p.id) as cost_usd,
       (select x.reason from admin.excluded_users x where x.user_id = p.id limit 1) as excluded
  from public.profiles p
  join auth.users u on u.id = p.id;

-- 5. 새 view ---------------------------------------------------------------------
-- 저장 (H2·H4): 저장한 문맥 수 · 재저장(이미 있던 뜻) · 새 뜻 AI/직접 추가(9-4 뜻 추가·직접 입력)
create or replace view admin.saves_daily as
with ex as (select user_id from admin.excluded_users),
s as (
  select (saved_at at time zone 'Asia/Seoul')::date as day, 'contexts' as k from public.contexts where user_id not in (select user_id from ex)
  union all
  select (created_at at time zone 'Asia/Seoul')::date, 'resave' from public.events where name = 'resave_detected' and user_id not in (select user_id from ex)
  union all
  select (created_at at time zone 'Asia/Seoul')::date, 'sense_' || created_by from public.senses where user_id not in (select user_id from ex)
)
select day,
       count(*) filter (where k = 'contexts') as contexts_saved,
       count(*) filter (where k = 'resave') as resaves,
       count(*) filter (where k = 'sense_ai') as senses_ai,
       count(*) filter (where k = 'sense_user') as senses_user
  from s
 group by 1;

-- 분석 시간 전체 p50/p95 (capture_stats는 경로·언어로 나뉘어 합칠 수 없음)
create or replace view admin.capture_latency_daily as
select (created_at at time zone 'Asia/Seoul')::date as day,
       count(*) filter (where analyzed_at is not null) as analyzed,
       round(percentile_cont(0.5) within group (order by extract(epoch from analyzed_at - created_at))
             filter (where analyzed_at is not null)::numeric, 1) as p50_secs,
       round(percentile_cont(0.95) within group (order by extract(epoch from analyzed_at - created_at))
             filter (where analyzed_at is not null)::numeric, 1) as p95_secs
  from public.captures
 where user_id not in (select user_id from admin.excluded_users)
 group by 1;

-- 설정 변경 (setting_changed: 알림·출제량·자동 저장·쉬운 단어·학습 언어) — 무엇을 많이 바꾸나
create or replace view admin.setting_changes as
select props ->> 'key' as key, count(*) as n, count(distinct user_id) as users, max(created_at) as last_at
  from public.events
 where name = 'setting_changed'
   and user_id not in (select user_id from admin.excluded_users)
 group by 1;

-- view 권한 (v2 default privileges가 주지만 한 번 더 — drop/create한 view 포함)
grant usage on schema admin to service_role;
grant select on all tables in schema admin to service_role;
revoke all on all tables in schema admin from public, anon, authenticated;
