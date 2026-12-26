-- AI 비용 상한과 크기 제한 (docs/bugfix-plan.md PR 6)
--   1. 한 사람 하루 AI 한도 + 동시에 불러도 넘지 않게 예상 비용을 먼저 잡기 (llm_holds, llm_reserve)
--   2. 앱이 직접 쓰는 칸의 크기 제한, 앱이 쓸 일 없는 칸의 쓰기 권한 회수 (profiles, events, senses)
--   3. log_install_events 하루 전체 상한
--   4. 이상한 값에도 열리는 관리자 view (share_funnel, retention_weekly)
-- 문서: docs/schema.md

-- 1. AI 비용 ------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('llm_user_daily_budget_usd', '0.2')      -- 한 사람이 하루(Asia/Seoul)에 쓸 수 있는 금액. null이면 제한 없음
on conflict (key) do nothing;

-- 부르는 중인 호출이 쓸 수 있는 가장 큰 금액. 끝나면 지우고, 함수가 중간에 죽어 남은 것은 5분 뒤부터 세지 않는다
create table public.llm_holds (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users (id) on delete cascade,
  amount_usd numeric(12,8) not null check (amount_usd >= 0),
  created_at timestamptz not null default now()
);
alter table public.llm_holds enable row level security;
revoke all on public.llm_holds from public, anon, authenticated;
grant all on public.llm_holds to service_role;

-- 한 사람 한도를 받지 않는 계정: app_metadata.role이 admin이나 dev (서버 키로만 바꿀 수 있는 칸)
create or replace function public.llm_limit_exempt(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from auth.users u
                  where u.id = p_user_id and u.raw_app_meta_data ->> 'role' in ('admin', 'dev'))
$$;
revoke execute on function public.llm_limit_exempt(uuid) from public, anon, authenticated;
grant execute on function public.llm_limit_exempt(uuid) to service_role;

-- LLM을 부르기 전에 예상 비용(가장 클 때)을 잡는다. 이미 쓴 돈 + 잡아 둔 돈 + 이번 금액이 상한을 넘으면 거절
--   → {hold: uuid|null, blocked: null|'total'|'user'}
create or replace function public.llm_reserve(
  p_user_id uuid, p_model text, p_input_tokens integer, p_output_tokens integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day    timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_live   timestamptz := now() - interval '5 minutes';
  v_total  numeric;
  v_user   numeric;
  v_amount numeric := 0;
  v_used   numeric;
  v_hold   uuid;
  p        public.llm_prices;
begin
  -- 동시에 온 요청을 한 줄로 세운다. 안 그러면 모두 같은 합계를 보고 통과한다
  perform pg_advisory_xact_lock(hashtext('public.llm_reserve'));
  delete from public.llm_holds where created_at < v_live;

  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end into v_total
    from public.app_settings where key = 'llm_daily_budget_usd';
  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end into v_user
    from public.app_settings where key = 'llm_user_daily_budget_usd';

  select * into p from public.llm_prices
   where model = p_model and effective_from <= (now() at time zone 'UTC')::date
   order by effective_from desc limit 1;
  if p.model is not null then
    v_amount := (greatest(coalesce(p_input_tokens, 0), 0)
                   * case when p.long_threshold is not null and p_input_tokens > p.long_threshold then coalesce(p.long_input, p.input) else p.input end
               + greatest(coalesce(p_output_tokens, 0), 0)
                   * case when p.long_threshold is not null and p_input_tokens > p.long_threshold then coalesce(p.long_output, p.output) else p.output end
                ) / 1000000.0;
  end if;

  if v_total is not null then
    select coalesce((select sum(cost_usd) from public.llm_calls where created_at >= v_day), 0)
         + coalesce((select sum(amount_usd) from public.llm_holds), 0) into v_used;
    if v_used >= v_total or v_used + v_amount > v_total then
      return jsonb_build_object('hold', null, 'blocked', 'total');
    end if;
  end if;

  if v_user is not null and p_user_id is not null and not public.llm_limit_exempt(p_user_id) then
    select coalesce((select sum(cost_usd) from public.llm_calls where user_id = p_user_id and created_at >= v_day), 0)
         + coalesce((select sum(amount_usd) from public.llm_holds where user_id = p_user_id), 0) into v_used;
    if v_used >= v_user or v_used + v_amount > v_user then
      return jsonb_build_object('hold', null, 'blocked', 'user');
    end if;
  end if;

  insert into public.llm_holds (user_id, amount_usd) values (p_user_id, v_amount) returning id into v_hold;
  return jsonb_build_object('hold', v_hold, 'blocked', null);
end;
$$;
revoke execute on function public.llm_reserve(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.llm_reserve(uuid, text, integer, integer) to service_role;

-- 2. 앱이 쓰는 칸 --------------------------------------------------------------
-- streak·마지막 학습일은 complete_quiz_session만, created_at은 가입 때만 정한다
revoke update on public.profiles from authenticated;
grant update (native_lang, target_lang, level, auto_save, quiz_size, hide_easy, notification_settings, timezone,
              onboarded_at, review_reminder, ai_consent_at) on public.profiles to authenticated;

-- native_lang은 프롬프트에 그대로 들어간다. 앱은 아직 ko만 쓴다
update public.profiles set native_lang = 'ko' where native_lang not in ('ko', 'en', 'ja', 'zh', 'es', 'fr');
alter table public.profiles
  add constraint profiles_native_lang_check check (native_lang in ('ko', 'en', 'ja', 'zh', 'es', 'fr'));

-- not valid: 이미 있는 행은 확인하지 않는다 (긴 값이 있어도 배포가 막히지 않게)
alter table public.profiles
  add constraint profiles_timezone_len check (length(timezone) <= 64) not valid,
  add constraint profiles_notification_settings_len check (octet_length(notification_settings::text) <= 2000) not valid;
alter table public.senses
  add constraint senses_meaning_len check (length(meaning) <= 1000) not valid,
  add constraint senses_tip_len check (length(tip) <= 2000) not valid;
alter table public.events
  add constraint events_name_len check (length(name) <= 64) not valid,
  add constraint events_props_len check (octet_length(props::text) <= 8000) not valid;

-- 기록 시각(created_at)과 주인(user_id)은 DB가 정한다
revoke insert on public.events from authenticated;
grant insert (name, props, client_ts) on public.events to authenticated;

-- 3. 설치 로그 -----------------------------------------------------------------
-- 설치 번호는 부르는 쪽이 정해서 설치마다 300행으로는 막지 못한다 → 하루 전체 20,000행 (설치 천 개쯤)
create index install_events_created_idx on public.install_events (created_at);

create or replace function public.log_install_events(p_install_id uuid, p_events jsonb default '[]'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_have  integer;
  v_today integer;
begin
  if p_install_id is null or jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'invalid_events' using errcode = '22023';
  end if;

  select count(*) into v_have from public.install_events where install_id = p_install_id;
  select count(*) into v_today from public.install_events where created_at > now() - interval '1 day';
  insert into public.install_events (install_id, user_id, name, props, client_ts)
  select p_install_id, v_uid, x.value ->> 'name',
         -- 아는 칸만, 짧은 값만
         coalesce((select jsonb_object_agg(k.key, k.value)
                     from jsonb_each(case when jsonb_typeof(x.value -> 'props') = 'object' then x.value -> 'props' else '{}'::jsonb end) k
                    where k.key in ('platform', 'dev', 'step', 'index', 'lang', 'mode', 'result', 'account')
                      and length(k.value::text) <= 60), '{}'::jsonb),
         -- 기기 시계가 이상하면 버림
         case when pg_input_is_valid(x.value ->> 'client_ts', 'timestamptz')
               and (x.value ->> 'client_ts')::timestamptz between now() - interval '30 days' and now() + interval '5 minutes'
              then (x.value ->> 'client_ts')::timestamptz end
    from jsonb_array_elements(p_events) with ordinality x
   where x.value ->> 'name' in ('install_opened', 'onboarding_view', 'account_submit', 'onboarding_done')
   order by x.ordinality
   limit greatest(0, least(300 - v_have, 20000 - v_today));

  if v_uid is not null then
    update public.install_events set user_id = v_uid where install_id = p_install_id and user_id is null;
  end if;
end;
$$;

-- 4. 관리자 view (열은 그대로) ---------------------------------------------------
-- 숫자가 너무 길면 합계가 넘쳐서 view 전체가 열리지 않았다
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
       sum((props ->> 'sentences_selected')::numeric) filter (where name = 'share_selection' and props ->> 'sentences_selected' ~ '^\d{1,6}$') as selection_sentences_selected,
       sum((props ->> 'sentences_total')::numeric) filter (where name = 'share_selection' and props ->> 'sentences_total' ~ '^\d{1,6}$') as selection_sentences_total,
       count(*) filter (where name = 'share_selection' and props ->> 'edited' = 'true') as selection_edited
  from public.events
 where name in ('share_opened', 'share_over_limit', 'share_selection', 'share_sent', 'share_cancelled', 'share_failed', 'app_opened')
   and user_id not in (select user_id from admin.excluded_users)
 group by 1;

-- 가입 시각이 -infinity 같은 값이면 주 목록을 만들지 못했다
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
