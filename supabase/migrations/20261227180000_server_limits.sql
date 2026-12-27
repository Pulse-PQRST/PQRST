-- 올리기 하루 상한, 공유 토큰 폐기, 연결된 앱의 주소, 가격을 모르는 모델의 비용, 관리자 통계 바로잡기 (docs/bugfix-plan.md PR 12)

-- 1. 하루에 보낼 수 있는 글과 사진 -----------------------------------------------------
--   AI 한도는 분석할 때만 본다. 한도를 다 써도 사진과 행은 쌓이므로 따로 막는다. null이면 제한 없음
insert into public.app_settings (key, value) values
  ('user_daily_captures', '100'),   -- 글과 사진을 합친 수
  ('user_daily_photos', '30');

create function public.capture_limit_reached(p_user_id uuid, p_image boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day    timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_all    numeric;
  v_photos numeric;
  n_all    bigint;
  n_photos bigint;
begin
  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end into v_all
    from public.app_settings where key = 'user_daily_captures';
  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end into v_photos
    from public.app_settings where key = 'user_daily_photos';
  -- Claude로 저장한 것(llm_import)은 이 길로 오지 않는다
  select count(*), count(*) filter (where source in ('share_image', 'in_app_image')) into n_all, n_photos
    from public.captures
   where user_id = p_user_id and created_at >= v_day
     and source in ('share_text', 'share_image', 'in_app_text', 'in_app_image');
  return (coalesce(n_all >= v_all, false) or (p_image and coalesce(n_photos >= v_photos, false)))
     and not public.llm_limit_exempt(p_user_id);
end;
$$;
revoke execute on function public.capture_limit_reached(uuid, boolean) from public, anon, authenticated;
grant execute on function public.capture_limit_reached(uuid, boolean) to service_role;

-- /capture가 올리기 전에 한 번 보지만, 동시에 온 요청은 모두 같은 수를 본다. 넣을 때 한 줄로 세워 다시 본다
create function public.check_capture_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.captures'), hashtext(new.user_id::text));
  if public.capture_limit_reached(new.user_id, new.source in ('share_image', 'in_app_image')) then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_capture_limit() from public, anon, authenticated;
create trigger captures_daily_limit
  before insert on public.captures
  for each row when (new.source in ('share_text', 'share_image', 'in_app_text', 'in_app_image'))
  execute function public.check_capture_limit();

-- 앱은 /capture로만 올린다. 저장소에 바로 올리면 상한을 지나친다
drop policy "captures_bucket_insert_own" on storage.objects;
drop policy "captures_bucket_update_own" on storage.objects;

-- 2. 로그아웃할 때 이 기기의 공유 토큰을 폐기한다 --------------------------------------------
create function public.revoke_capture_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.capture_tokens set revoked_at = now()
   where user_id = (select auth.uid()) and revoked_at is null
     and token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$$;
revoke execute on function public.revoke_capture_token(text) from public, anon;
grant execute on function public.revoke_capture_token(text) to authenticated;

-- 3. 연결된 앱의 받는 주소 ---------------------------------------------------------------
--   이름은 누구나 'Claude'로 등록할 수 있다. 앱이 주소를 같이 보여 준다. 내가 허용한 앱만 준다
create function public.connected_app_uris()
returns table (client_id uuid, redirect_uris text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.redirect_uris::text
    from auth.oauth_clients c
   where exists (select 1 from auth.oauth_consents o
                  where o.client_id = c.id and o.user_id = (select auth.uid()) and o.revoked_at is null)
$$;
revoke execute on function public.connected_app_uris() from public, anon;
grant execute on function public.connected_app_uris() to authenticated;

-- 4. 가격을 모르는 모델 ------------------------------------------------------------------
--   전에는 0원으로 쳐서 한도가 꺼졌다. AI를 멈추지 않고, 가격표에서 가장 비싼 모델 값으로 센다
create function public.llm_price(p_model text, p_day date)
returns public.llm_prices
language sql
stable
security definer
set search_path = ''
as $$
  select p from public.llm_prices p
   order by (p.model = p_model and p.effective_from <= p_day) desc,
            case when p.model = p_model and p.effective_from <= p_day then p.effective_from end desc nulls last,
            p.output desc, p.input desc
   limit 1
$$;
revoke execute on function public.llm_price(text, date) from public, anon, authenticated;
grant execute on function public.llm_price(text, date) to service_role;

-- 20261213180000과 같고 가격만 llm_price로 찾는다
create or replace function public.llm_calls_set_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p      public.llm_prices;
  v_long boolean;
begin
  if new.cost_usd is not null and new.cost_usd > 0 then return new; end if;
  p := public.llm_price(new.model, (new.created_at at time zone 'UTC')::date);
  if p.model is null then
    new.cost_usd := 0;
    return new;
  end if;
  v_long := p.long_threshold is not null
            and new.input_tokens + new.cache_read_tokens + new.cache_write_tokens > p.long_threshold;
  new.cost_usd := round((
      new.input_tokens       * case when v_long then coalesce(p.long_input, p.input) else p.input end
    + new.output_tokens      * case when v_long then coalesce(p.long_output, p.output) else p.output end
    + new.cache_read_tokens  * case when v_long then coalesce(p.long_cache_read, p.cache_read) else p.cache_read end
    + new.cache_write_tokens * case when v_long then coalesce(p.long_cache_write, p.cache_write) else p.cache_write end
  ) / 1000000.0, 8);
  return new;
end;
$$;

-- 20261227130000과 같고 가격만 llm_price로 찾는다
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

  p := public.llm_price(p_model, (now() at time zone 'UTC')::date);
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

-- 5. 관리자 통계 -------------------------------------------------------------------------
--   앱이 만들지 않는 값을 API로 넣어도 열린다
create or replace view admin.notification_settings as
select count(*) as users,
       count(*) filter (where notification_settings -> 'enabled' = 'true') as enabled,
       count(*) filter (where notification_settings -> 'auto_time' = 'true') as auto_time,
       count(*) filter (where jsonb_typeof(notification_settings -> 'times') = 'array' and notification_settings -> 'times' <> '[]') as custom_times,
       count(*) filter (where jsonb_typeof(notification_settings -> 'quiet') = 'array') as quiet_set,
       count(*) filter (where notification_settings -> 'skipped' = 'true') as skipped
  from public.profiles
 where onboarded_at is not null
   and id not in (select user_id from admin.excluded_users);

--   분석 시간은 마지막으로 시작한 때부터. 다음 날 다시 시도하면 하루로 나왔다
create or replace view admin.capture_latency_daily as
select (created_at at time zone 'Asia/Seoul')::date as day,
       count(*) filter (where analyzed_at is not null) as analyzed,
       round(percentile_cont(0.5) within group (order by extract(epoch from analyzed_at - coalesce(analysis_started_at, created_at)))
             filter (where analyzed_at is not null)::numeric, 1) as p50_secs,
       round(percentile_cont(0.95) within group (order by extract(epoch from analyzed_at - coalesce(analysis_started_at, created_at)))
             filter (where analyzed_at is not null)::numeric, 1) as p95_secs
  from public.captures
 where user_id not in (select user_id from admin.excluded_users)
 group by 1;

create or replace view admin.capture_stats as
select (created_at at time zone 'Asia/Seoul')::date as day, source, lang,
       count(*) as total,
       count(*) filter (where status = 'done') as done,
       count(*) filter (where status = 'failed') as failed,
       count(*) filter (where status = 'duplicate') as duplicate,
       count(*) filter (where status = 'analyzing' and analysis_started_at < now() - interval '2 minutes') as stuck,
       round(percentile_cont(0.5) within group (order by extract(epoch from analyzed_at - coalesce(analysis_started_at, created_at)))
             filter (where analyzed_at is not null)::numeric, 1) as p50_secs,
       round(percentile_cont(0.95) within group (order by extract(epoch from analyzed_at - coalesce(analysis_started_at, created_at)))
             filter (where analyzed_at is not null)::numeric, 1) as p95_secs
  from public.captures
 where user_id not in (select user_id from admin.excluded_users)
 group by 1, 2, 3;

-- 20261227140000과 같고 완료 이벤트를 한 번만 남긴다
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
  v_g        record;
  v_first    boolean;
  v_again    boolean;
  v_level    jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  -- 응답을 받지 못해 다시 부른 것이면 이벤트를 또 남기지 않는다
  select completed_at is not null into v_again from public.quiz_sessions
   where id = p_session_id and user_id = v_uid for update;
  update public.quiz_sessions set completed_at = coalesce(completed_at, now())
   where id = p_session_id and user_id = v_uid
  returning * into v_s;
  if v_s.id is null then
    raise exception 'session_not_found' using errcode = 'P0002';
  end if;
  perform public.mark_study_day(v_uid, v_s.local_date);
  select * into v_p from public.profiles where id = v_uid;
  select * into v_g from public.study_goal(v_uid, v_s.local_date);

  v_first := not exists (
    select 1 from public.quiz_sessions
     where user_id = v_s.user_id and local_date = v_s.local_date and completed_at is not null and id <> v_s.id);

  if not v_again then
    insert into public.events (user_id, name, props)
    values (v_s.user_id, 'quiz_completed', jsonb_build_object(
      'session_id', v_s.id, 'local_date', v_s.local_date, 'seen', v_s.seen_count,
      'composed', v_s.composed_count, 'correct', v_s.correct_count, 'first_today', v_first,
      'solved_today', v_g.done, 'goal', v_g.goal, 'goal_met', v_g.goal_met));
  end if;

  if v_p.target_lang is not null then
    v_level := public.evaluate_level(v_uid, v_p.target_lang);
  end if;

  return jsonb_build_object('seen_count', v_s.seen_count, 'composed_count', v_s.composed_count,
                            'correct_count', v_s.correct_count, 'streak_days', v_p.streak_days, 'remaining', v_g.remaining,
                            'solved_today', v_g.done, 'goal', v_g.goal, 'goal_met', v_g.goal_met,
                            'level', coalesce(v_level, jsonb_build_object('changed', false)));
end;
$$;
