-- =============================================================================
-- 관리자 웹 집계 view (plan.md §13.2·13.4) — admin 스키마, service_role만 (v2에서 권한 설정)
--   관리자 웹(apps/web)이 서버에서 secret 키로 읽는다. 앱(authenticated)은 못 읽음.
--   날짜는 Asia/Seoul 기준 (팀·사용자 모두 한국). 개인정보: MVP 기간 한정 원문 열람 (§13.1, D8·D9와 같이 재검토)
-- =============================================================================

-- 공통: 사용자가 '활동한 날' — 앱 열기·캡처·퀴즈 완료 중 하나라도 있으면
create or replace view admin.user_activity_days as
select distinct user_id, (created_at at time zone 'Asia/Seoul')::date as day
  from public.events
 where name in ('app_opened', 'share_sent', 'quiz_completed', 'review_confirmed')
union
select distinct user_id, (created_at at time zone 'Asia/Seoul')::date
  from public.captures;

-- 오늘 요약·추이 (최근 90일) — 대시보드 첫 화면
create or replace view admin.daily_overview as
with days as (
  select generate_series((now() at time zone 'Asia/Seoul')::date - 89, (now() at time zone 'Asia/Seoul')::date, '1 day')::date as day
)
select d.day,
  (select count(*) from public.profiles p where (p.created_at at time zone 'Asia/Seoul')::date = d.day) as new_users,
  (select count(distinct a.user_id) from admin.user_activity_days a where a.day = d.day) as dau,
  (select count(distinct a.user_id) from admin.user_activity_days a where a.day between d.day - 6 and d.day) as wau,
  (select count(*) from public.captures c where (c.created_at at time zone 'Asia/Seoul')::date = d.day) as captures,
  (select count(*) from public.captures c where (c.created_at at time zone 'Asia/Seoul')::date = d.day and c.status = 'failed') as captures_failed,
  (select count(*) from public.events e where e.name = 'review_confirmed' and (e.created_at at time zone 'Asia/Seoul')::date = d.day) as reviews_confirmed,
  (select count(*) from public.events e where e.name = 'quiz_completed' and (e.created_at at time zone 'Asia/Seoul')::date = d.day) as quizzes_completed,
  (select coalesce(sum(l.cost_usd), 0) from public.llm_calls l where (l.created_at at time zone 'Asia/Seoul')::date = d.day) as llm_cost_usd
from days d;

-- 가입일 묶음별 D1·D3·D7 잔존
create or replace view admin.retention_cohort as
select (p.created_at at time zone 'Asia/Seoul')::date as cohort_day,
       count(*) as users,
       count(*) filter (where exists (select 1 from admin.user_activity_days a where a.user_id = p.id and a.day = (p.created_at at time zone 'Asia/Seoul')::date + 1)) as d1,
       count(*) filter (where exists (select 1 from admin.user_activity_days a where a.user_id = p.id and a.day = (p.created_at at time zone 'Asia/Seoul')::date + 3)) as d3,
       count(*) filter (where exists (select 1 from admin.user_activity_days a where a.user_id = p.id and a.day = (p.created_at at time zone 'Asia/Seoul')::date + 7)) as d7
  from public.profiles p
 group by 1;

-- 온보딩 단계별 (onboarding_step 이벤트, §13.3)
create or replace view admin.onboarding_funnel as
select props ->> 'step' as step, props ->> 'action' as action,
       count(*) as events, count(distinct user_id) as users
  from public.events
 where name = 'onboarding_step'
 group by 1, 2;

-- 공유 퍼널 (H1) — 일별 이벤트 수
create or replace view admin.share_funnel as
select (created_at at time zone 'Asia/Seoul')::date as day,
       count(*) filter (where name = 'share_opened') as opened,
       count(*) filter (where name = 'share_over_limit') as over_limit,
       count(*) filter (where name = 'share_selection') as selection,
       count(*) filter (where name = 'share_sent') as sent,
       count(*) filter (where name = 'share_cancelled') as cancelled,
       count(*) filter (where name = 'share_failed') as failed,
       count(*) filter (where name = 'app_opened' and props ->> 'from' = 'share') as app_opened_from_share,
       count(*) filter (where name = 'app_opened' and props ->> 'from' = 'notification') as app_opened_from_notification
  from public.events
 where name in ('share_opened', 'share_over_limit', 'share_selection', 'share_sent', 'share_cancelled', 'share_failed', 'app_opened')
 group by 1;

-- 캡처·분석 품질 (일·경로·언어별): 성공·실패·중복·분석 시간 p50/p95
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
 group by 1, 2, 3;

create or replace view admin.analysis_errors as
select coalesce(error, '(none)') as error, count(*) as n, max(created_at) as last_at
  from public.captures where status = 'failed'
 group by 1;

-- 검토 품질 (H2): 확정 이벤트·후보 상태·뜻 수정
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
 group by 1;

create or replace view admin.sense_edits as
select (created_at at time zone 'Asia/Seoul')::date as day, props ->> 'where' as where_, count(*) as n
  from public.events where name = 'sense_edited'
 group by 1, 2;

-- 학습 (H4): 유형별 정답률·풀이 시간·채점 방식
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
 group by 1;

create or replace view admin.card_states as
select c.state, count(*) as cards,
       count(*) filter (where c.due <= now()) as due_now
  from public.cards c
  join public.senses s on s.id = c.sense_id and s.deleted_at is null
  join public.expressions e on e.id = s.expression_id and e.deleted_at is null
 group by 1;

create or replace view admin.quiz_sessions_daily as
select local_date as day,
       count(*) as started,
       count(*) filter (where completed_at is not null) as completed,
       round(avg(seen_count) filter (where completed_at is not null), 1) as avg_seen,
       count(*) filter (where (select count(*) from public.events e where e.name = 'resave_detected' and e.user_id = s.user_id and (e.created_at at time zone 'Asia/Seoul')::date = s.local_date) > 0) as users_with_resave
  from public.quiz_sessions s
 group by 1;

-- 알림 설정 분포
create or replace view admin.notification_settings as
select count(*) as users,
       count(*) filter (where (notification_settings ->> 'enabled')::boolean) as enabled,
       count(*) filter (where (notification_settings ->> 'auto_time')::boolean) as auto_time,
       count(*) filter (where jsonb_array_length(coalesce(notification_settings -> 'times', '[]')) > 0) as custom_times,
       count(*) filter (where jsonb_typeof(notification_settings -> 'quiet') = 'array') as quiet_set,
       count(*) filter (where (notification_settings ->> 'skipped')::boolean) as skipped
  from public.profiles where onboarded_at is not null;

-- 콘텐츠: 언어별·CEFR별 저장 뜻 수, 사용자 레벨 대비 난이도(쉬움·비슷·어려움)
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
 group by 1, 2;

create or replace view admin.top_expressions as
select e.lang, e.norm_key, count(distinct e.user_id) as users, count(*) as saves
  from public.expressions e
 where e.deleted_at is null
 group by 1, 2;

create or replace view admin.level_changes as
select (created_at at time zone 'Asia/Seoul')::date as day, props ->> 'lang' as lang,
       props ->> 'reason' as reason, props ->> 'from' as from_level, props ->> 'to' as to_level, count(*) as n
  from public.events where name = 'level_changed'
 group by 1, 2, 3, 4, 5;

-- LLM 비용: 일·함수·모델·프롬프트 버전별
create or replace view admin.llm_cost_daily as
select (created_at at time zone 'Asia/Seoul')::date as day, fn, model, prompt_version,
       count(*) as calls,
       count(*) filter (where not ok) as failed,
       sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens,
       sum(cache_read_tokens) as cache_read_tokens, sum(cache_write_tokens) as cache_write_tokens,
       sum(cost_usd) as cost_usd,
       sum(cost_usd) filter (where not ok) as failed_cost_usd,
       round(percentile_cont(0.5) within group (order by latency_ms))::integer as p50_latency_ms,
       round(percentile_cont(0.95) within group (order by latency_ms))::integer as p95_latency_ms
  from public.llm_calls
 group by 1, 2, 3, 4;

-- 사용자 목록·사용자별 요약
create or replace view admin.users as
select p.id as user_id, p.created_at, p.onboarded_at, u.is_anonymous, u.email, p.target_lang,
       (select string_agg(ul.lang || ':' || ul.level || case when ul.level_auto then '(auto)' else '' end, ' ' order by ul.position)
          from public.user_languages ul where ul.user_id = p.id) as languages,
       p.auto_save, p.quiz_size, p.streak_days, p.last_study_date,
       (select count(*) from public.captures c where c.user_id = p.id) as captures,
       (select count(*) from public.expressions e where e.user_id = p.id and e.deleted_at is null) as expressions,
       (select count(*) from public.review_logs r where r.user_id = p.id and r.judged_by <> 'resave') as reviews,
       (select max(a.day) from admin.user_activity_days a where a.user_id = p.id) as last_active,
       (select coalesce(sum(l.cost_usd), 0) from public.llm_calls l where l.user_id = p.id) as cost_usd
  from public.profiles p
  join auth.users u on u.id = p.id;

-- 사용자 타임라인 (가입·캡처·검토·퀴즈·설정 변경…) — events + captures
create or replace view admin.user_timeline as
select user_id, created_at, name as kind, props from public.events
union all
select user_id, created_at, 'capture:' || status, jsonb_build_object('capture_id', id, 'source', source, 'lang', lang, 'error', error)
  from public.captures;

-- view 권한: v2의 default privileges가 service_role select만 줌. 혹시 몰라 한 번 더
grant usage on schema admin to service_role;
grant select on all tables in schema admin to service_role;
revoke all on all tables in schema admin from public, anon, authenticated;
