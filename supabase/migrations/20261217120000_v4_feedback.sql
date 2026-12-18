-- =============================================================================
-- v4 — 4차 피드백 (12/17)
--   1. profiles: '학습 시작' 전 검토 안내(review_reminder), 알림 설정 새 모양(하루 횟수·방해 금지·Streak 알림)
--   2. 앱 쓰기 칸 추가: senses(tip, deleted_at) — 9-4 편집에서 팁 고치기·뜻 삭제
--   3. extra_quiz — '추가 학습하기' (기한 전 카드도 풀기, Anki 맞춤 공부 세션)
--   4. complete_quiz_session — 오늘 목표(하루 문제 개수)를 채워야 streak 연장
--   5. captures.analysis_started_at — '분석이 오래 걸려요' 판단을 만든 때가 아니라 마지막 분석 시작 기준으로 (재시도·재인식)
-- 문서: docs/schema.md
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. profiles
-- -----------------------------------------------------------------------------
-- 검토할 표현이 남았는데 '학습 시작'을 누르면 먼저 안내 (설정에서 끔, 기본 켬)
alter table public.profiles add column review_reminder boolean not null default true;

-- notification_settings v3 모양 (알림 9·10번)
--   {enabled, skipped, daily_count: 2~5, quiet: ["HH:MM","HH:MM"], streak_nudge}
--   발송 시각은 앱이 계산 (apps/mobile/src/lib/notify-plan.ts). v2 키(auto_time·times·nudge_time)는 남겨 두고 안 씀
alter table public.profiles alter column notification_settings set default
  '{"enabled": true, "skipped": false, "daily_count": 2, "quiet": ["23:00", "08:00"], "streak_nudge": true}'::jsonb;

update public.profiles set notification_settings = notification_settings
  || jsonb_build_object(
       'daily_count', 2,
       'streak_nudge', true,
       'quiet', case when jsonb_typeof(notification_settings -> 'quiet') = 'array'
                     then notification_settings -> 'quiet' else '["23:00", "08:00"]'::jsonb end)
where not (notification_settings ? 'daily_count');


-- -----------------------------------------------------------------------------
-- 2. 앱 쓰기 칸 — 9-4 편집: 뜻·팁 고치기, 뜻 삭제(soft delete). RLS(user_id = auth.uid())는 그대로
-- -----------------------------------------------------------------------------
grant update (meaning, tip, deleted_at) on public.senses to authenticated;


-- -----------------------------------------------------------------------------
-- 5. captures.analysis_started_at — 마지막으로 분석을 시작한 때 (처음 = 만든 때, 다시 시도·영역 다시 지정 때 /analyze가 now())
--    앱·/analyze의 '2분 넘게 분석 중 → 멈춤' 판단이 이 값을 본다 (만든 지 오래된 캡처를 다시 분석해도 바로 멈춤으로 보지 않게)
-- -----------------------------------------------------------------------------
alter table public.captures add column analysis_started_at timestamptz not null default now();
update public.captures set analysis_started_at = created_at;

-- 관리자 capture_stats의 stuck도 같은 기준으로 (컬럼·순서는 admin_views_v2 그대로 — 관리자 웹 쿼리 영향 없음)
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


-- -----------------------------------------------------------------------------
-- 3. extra_quiz(p_limit) — 추가 학습하기: 아직 기한이 안 된 카드를 기한이 가까운 순으로, 카드마다 문제 1개
--   today_quiz와 같은 모양·같은 문제 고르기. 채점은 같은 /grade (FSRS도 그대로 갱신 — 미리 복습)
-- -----------------------------------------------------------------------------
create or replace function public.extra_quiz(p_limit integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with pick as (
    select c.id as card_id, c.sense_id, c.state, c.reps, c.due,
           s.meaning, s.grammar, s.reading, s.tip, e.id as expression_id, e.text as expression, e.base_form
      from public.cards c
      join public.senses s on s.id = c.sense_id and s.deleted_at is null
      join public.expressions e on e.id = s.expression_id and e.deleted_at is null
     where c.user_id = (select auth.uid())
       and e.lang = (select target_lang from public.profiles where id = (select auth.uid()))
       and c.due > now()
     order by c.due
     limit greatest(1, least(coalesce(p_limit, 20), 50))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'quiz_item_id', q.id, 'card_id', d.card_id, 'sense_id', d.sense_id, 'type', q.type,
           'prompt', q.prompt, 'model_answer', q.model_answer,
           'expression', coalesce(d.base_form, d.expression), 'meaning', d.meaning,
           'grammar', d.grammar, 'article', d.grammar ->> 'article', 'reading', d.reading, 'tip', d.tip,
           'context', x.sentence, 'context_translation', x.translation,
           'card_state', d.state) order by d.due), '[]'::jsonb)
    from pick d
    cross join lateral (
      select qi.* from public.quiz_items qi
       where qi.sense_id = d.sense_id and qi.status = 'ready'
       order by public.quiz_type_rank(d.state, d.reps, qi.type), qi.used_at nulls first, qi.created_at
       limit 1
    ) q
    left join lateral (
      select ctx.sentence, ctx.translation from public.contexts ctx
       where ctx.sense_id = d.sense_id and ctx.sentence is not null
       order by ctx.saved_at desc limit 1
    ) x on true
$$;
revoke execute on function public.extra_quiz(integer) from public, anon;
grant execute on function public.extra_quiz(integer) to authenticated;


-- -----------------------------------------------------------------------------
-- 4. complete_quiz_session — 오늘 목표를 채워야 streak 연장
--   목표 = profiles.quiz_size. 오늘(세션 local_date) 푼 문제 수(모든 세션의 review_logs)가 목표 이상이거나,
--   지금 언어에 기한이 된 카드가 더 없으면 달성. 달성한 날만 streak·last_study_date를 바꾼다
--   (중간에 나간 세션은 완료로 안 치지만 푼 문제는 오늘 수에 들어감)
-- -----------------------------------------------------------------------------
create or replace function public.complete_quiz_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_s        public.quiz_sessions;
  v_p        public.profiles;
  v_streak   integer;
  v_first    boolean;
  v_level    jsonb;
  v_solved   integer;
  v_due_left boolean;
  v_goal_met boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  update public.quiz_sessions set completed_at = coalesce(completed_at, now())
   where id = p_session_id and user_id = v_uid
  returning * into v_s;
  if v_s.id is null then
    raise exception 'session_not_found' using errcode = 'P0002';
  end if;
  select * into v_p from public.profiles where id = v_uid;

  select count(*) into v_solved
    from public.review_logs rl
    join public.quiz_sessions qs on qs.id = rl.session_id
   where qs.user_id = v_uid and qs.local_date = v_s.local_date;

  -- 오늘 이미 푼 카드(틀려서 몇 분 뒤 다시 기한이 된 학습 단계 카드 등)는 '남은 복습'으로 치지 않음
  select exists (
    select 1 from public.cards c
      join public.senses s on s.id = c.sense_id and s.deleted_at is null
      join public.expressions e on e.id = s.expression_id and e.deleted_at is null
     where c.user_id = v_uid and e.lang = v_p.target_lang and c.due <= now()
       and not exists (
         select 1 from public.review_logs rl
           join public.quiz_sessions qs on qs.id = rl.session_id
          where rl.card_id = c.id and qs.local_date = v_s.local_date)
  ) into v_due_left;

  v_goal_met := v_solved >= coalesce(v_p.quiz_size, 20) or not v_due_left;

  if v_goal_met then
    update public.profiles p set
      streak_days = case
        when p.last_study_date = v_s.local_date then p.streak_days
        when p.last_study_date = v_s.local_date - 1 then p.streak_days + 1
        else 1 end,
      last_study_date = greatest(coalesce(p.last_study_date, v_s.local_date), v_s.local_date)
    where p.id = v_uid
    returning streak_days into v_streak;
  else
    v_streak := v_p.streak_days;
  end if;

  v_first := not exists (
    select 1 from public.quiz_sessions
     where user_id = v_s.user_id and local_date = v_s.local_date and completed_at is not null and id <> v_s.id);

  insert into public.events (user_id, name, props)
  values (v_s.user_id, 'quiz_completed', jsonb_build_object(
    'session_id', v_s.id, 'local_date', v_s.local_date, 'seen', v_s.seen_count,
    'composed', v_s.composed_count, 'correct', v_s.correct_count, 'first_today', v_first,
    'solved_today', v_solved, 'goal', v_p.quiz_size, 'goal_met', v_goal_met));

  if v_p.target_lang is not null then
    v_level := public.evaluate_level(v_uid, v_p.target_lang);
  end if;

  return jsonb_build_object('seen_count', v_s.seen_count, 'composed_count', v_s.composed_count,
                            'correct_count', v_s.correct_count, 'streak_days', v_streak,
                            'solved_today', v_solved, 'goal', v_p.quiz_size, 'goal_met', v_goal_met,
                            'level', coalesce(v_level, jsonb_build_object('changed', false)));
end;
$$;
revoke execute on function public.complete_quiz_session(uuid) from public, anon;
grant execute on function public.complete_quiz_session(uuid) to authenticated;
