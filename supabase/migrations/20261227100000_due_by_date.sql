-- 복습을 날짜 기준으로, 채점은 한 번만
--   1. 새 카드(0)와 복습 카드(2)는 사용자 시간대의 '오늘'이 기한이면 시각과 상관없이 오늘 낸다.
--      몇 분 뒤 다시 보는 학습 단계(1, 3)는 전처럼 시각을 지킨다
--      today_quiz · extra_quiz · review_due · complete_quiz_session이 같은 기준을 쓴다 (앱 lib/notifications.ts의 dueCount도)
--   2. 채점 요청 번호. 응답을 못 받고 다시 보내면 복습을 또 기록하지 않고 처음 결과를 돌려준다
--   3. complete_quiz_session: 날짜가 뒤로 가도 streak을 끊지 않는다

-- 그 시간대에서 p_date(없으면 오늘)가 끝나는 시각. 모르는 시간대면 서울 (profiles.timezone은 앱이 쓰는 값이라 잘못될 수 있다)
create function public.local_day_end(p_tz text, p_date date default null)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_tz text := coalesce(p_tz, 'Asia/Seoul');
begin
  begin
    perform now() at time zone v_tz;
  exception when invalid_parameter_value then
    v_tz := 'Asia/Seoul';
  end;
  return (coalesce(p_date, (now() at time zone v_tz)::date) + 1)::timestamp at time zone v_tz;
end;
$$;
revoke execute on function public.local_day_end(text, date) from public, anon;
grant execute on function public.local_day_end(text, date) to authenticated, service_role;

create or replace function public.today_quiz(p_limit integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with due as (
    select c.id as card_id, c.sense_id, c.state, c.reps, c.stability, c.due,
           s.meaning, s.grammar, s.reading, s.tip, e.id as expression_id, e.text as expression, e.base_form
      from public.cards c
      join public.senses s on s.id = c.sense_id and s.deleted_at is null
      join public.expressions e on e.id = s.expression_id and e.deleted_at is null
     where c.user_id = (select auth.uid())
       and e.lang = (select target_lang from public.profiles where id = (select auth.uid()))
       and (c.due <= now() or (c.state in (0, 2) and c.due < (select public.local_day_end(p.timezone) from public.profiles p where p.id = (select auth.uid()))))
     order by c.due
     limit greatest(1, least(coalesce(p_limit, 20), 50))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'quiz_item_id', q.id, 'card_id', d.card_id, 'sense_id', d.sense_id, 'type', q.type,
           'prompt', q.prompt, 'model_answer', q.model_answer,
           'expression', coalesce(d.base_form, d.expression), 'meaning', d.meaning,
           'grammar', d.grammar, 'article', d.grammar ->> 'article', 'reading', d.reading, 'tip', d.tip,
           'context', x.sentence, 'context_translation', x.translation,
           'form', case when q.type = 'flashcard' then public.sentence_form(d.sense_id, coalesce(x.sentence, q.prompt ->> 'example')) end,
           'card_state', d.state) order by d.due), '[]'::jsonb)
    from due d
    cross join lateral public.pick_quiz_item(d.sense_id, d.state, d.reps, d.stability) q
    left join lateral (
      select ctx.sentence, ctx.translation from public.contexts ctx
       where ctx.sense_id = d.sense_id and ctx.sentence is not null
       order by ctx.saved_at desc limit 1
    ) x on true
$$;

create or replace function public.extra_quiz(p_limit integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with pick as (
    select c.id as card_id, c.sense_id, c.state, c.reps, c.stability, c.due,
           s.meaning, s.grammar, s.reading, s.tip, e.id as expression_id, e.text as expression, e.base_form
      from public.cards c
      join public.senses s on s.id = c.sense_id and s.deleted_at is null
      join public.expressions e on e.id = s.expression_id and e.deleted_at is null
     where c.user_id = (select auth.uid())
       and e.lang = (select target_lang from public.profiles where id = (select auth.uid()))
       and c.due > now() and (c.state in (1, 3) or c.due >= (select public.local_day_end(p.timezone) from public.profiles p where p.id = (select auth.uid())))
     order by c.due
     limit greatest(1, least(coalesce(p_limit, 20), 50))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'quiz_item_id', q.id, 'card_id', d.card_id, 'sense_id', d.sense_id, 'type', q.type,
           'prompt', q.prompt, 'model_answer', q.model_answer,
           'expression', coalesce(d.base_form, d.expression), 'meaning', d.meaning,
           'grammar', d.grammar, 'article', d.grammar ->> 'article', 'reading', d.reading, 'tip', d.tip,
           'context', x.sentence, 'context_translation', x.translation,
           'form', case when q.type = 'flashcard' then public.sentence_form(d.sense_id, coalesce(x.sentence, q.prompt ->> 'example')) end,
           'card_state', d.state) order by d.due), '[]'::jsonb)
    from pick d
    cross join lateral public.pick_quiz_item(d.sense_id, d.state, d.reps, d.stability) q
    left join lateral (
      select ctx.sentence, ctx.translation from public.contexts ctx
       where ctx.sense_id = d.sense_id and ctx.sentence is not null
       order by ctx.saved_at desc limit 1
    ) x on true
$$;

create or replace function public.review_due(p_lang text default null, p_limit integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select coalesce(p_lang, (select target_lang from public.profiles where id = (select auth.uid()))) as lang
  ),
  due_all as (
    select c.id as card_id, c.sense_id, c.state, c.due, e.lang,
           s.meaning, s.grammar, s.reading, s.tip, e.text as expression, e.base_form, e.kind
      from public.cards c
      join public.senses s on s.id = c.sense_id and s.deleted_at is null
      join public.expressions e on e.id = s.expression_id and e.deleted_at is null
     where c.user_id = (select auth.uid())
       and (c.due <= now() or (c.state in (0, 2) and c.due < (select public.local_day_end(p.timezone) from public.profiles p where p.id = (select auth.uid()))))
  ),
  picked as (
    select d.* from due_all d, me
     where d.lang = me.lang
     order by d.due
     limit greatest(1, least(coalesce(p_limit, 20), 50))
  )
  select jsonb_build_object(
    'lang', (select lang from me),
    'due_total', (select count(*) from due_all d, me where d.lang = me.lang),
    'due_by_lang', coalesce((select jsonb_object_agg(lang, n) from (select lang, count(*) as n from due_all group by lang) g),
                            '{}'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'card_id', p.card_id,
               'expression', coalesce(p.base_form, p.expression), 'kind', p.kind,
               'meaning', p.meaning, 'reading', p.reading, 'grammar', p.grammar, 'tip', p.tip,
               'context', x.sentence, 'context_translation', x.translation,
               'card_state', p.state) order by p.due)
        from picked p
        left join lateral (
          select ctx.sentence, ctx.translation from public.contexts ctx
           where ctx.sense_id = p.sense_id and ctx.sentence is not null
           order by ctx.saved_at desc limit 1
        ) x on true), '[]'::jsonb)
  )
$$;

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
     where c.user_id = v_uid and e.lang = v_p.target_lang and (c.due <= now() or (c.state in (0, 2) and c.due < public.local_day_end(v_p.timezone, v_s.local_date)))
       and not exists (
         select 1 from public.review_logs rl
           join public.quiz_sessions qs on qs.id = rl.session_id
          where rl.card_id = c.id and qs.local_date = v_s.local_date)
  ) into v_due_left;

  -- 기한 카드가 없어도 오늘 한 문제는 풀어야 달성 (건너뛰기만 하고 끝낸 세션으로 streak이 늘지 않게)
  v_goal_met := v_solved >= coalesce(v_p.quiz_size, 20) or (not v_due_left and v_solved > 0);

  if v_goal_met then
    update public.profiles p set
      streak_days = case
        -- 시간대를 옮기거나 자정을 넘겨 끝내서 날짜가 뒤로 가도 끊지 않는다
        when p.last_study_date >= v_s.local_date then p.streak_days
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

alter table public.review_logs
  add column request_id uuid,
  add column result jsonb;
comment on column public.review_logs.request_id is '앱이 문제를 낼 때마다 붙이는 번호. 같은 번호로 다시 오면 처음 결과를 돌려준다. 옛 앱과 재저장은 null';
comment on column public.review_logs.result is '/grade가 앱에 돌려준 값';
create unique index review_logs_request_idx on public.review_logs (user_id, request_id) where request_id is not null;

create or replace function public.apply_review(p_user_id uuid, p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_card    uuid := (p_payload ->> 'card_id')::uuid;
  v_item    uuid := (p_payload ->> 'quiz_item_id')::uuid;
  v_session uuid := nullif(p_payload ->> 'session_id', '')::uuid;
  v_type    text;
  v_correct boolean := (p_payload ->> 'is_correct')::boolean;
  v_log     uuid;
  v_request uuid := nullif(p_payload ->> 'request_id', '')::uuid;
  r         jsonb := p_payload -> 'card';
begin
  select qi.type into v_type
    from public.quiz_items qi join public.cards c on c.sense_id = qi.sense_id
   where qi.id = v_item and c.id = v_card and qi.user_id = p_user_id and c.user_id = p_user_id;
  if v_type is null then
    raise exception 'quiz_item_not_found' using errcode = 'P0002';
  end if;

  if v_request is not null then
    -- 같은 요청이 동시에 와도 하나씩 처리한다
    perform 1 from public.cards where id = v_card for update;
    select id into v_log from public.review_logs where user_id = p_user_id and request_id = v_request;
    if v_log is not null then
      return v_log;
    end if;
  end if;

  update public.cards set
    due            = (r ->> 'due')::timestamptz,
    stability      = (r ->> 'stability')::double precision,
    difficulty     = (r ->> 'difficulty')::double precision,
    elapsed_days   = (r ->> 'elapsed_days')::integer,
    scheduled_days = (r ->> 'scheduled_days')::integer,
    learning_steps = (r ->> 'learning_steps')::integer,
    reps           = (r ->> 'reps')::integer,
    lapses         = (r ->> 'lapses')::integer,
    state          = (r ->> 'state')::smallint,
    last_review    = (r ->> 'last_review')::timestamptz
  where id = v_card;

  insert into public.review_logs (id, user_id, card_id, quiz_item_id, session_id, rating, is_correct, judged_by,
                                  judge_status, answer_text, feedback, fsrs_log, latency_ms, request_id, result)
  values (coalesce(nullif(p_payload ->> 'log_id', '')::uuid, gen_random_uuid()), p_user_id, v_card, v_item, v_session, (p_payload ->> 'rating')::smallint, v_correct,
          p_payload ->> 'judged_by', 'done', left(p_payload ->> 'answer_text', 500), p_payload -> 'feedback',
          p_payload -> 'fsrs_log', (p_payload ->> 'latency_ms')::integer,
          v_request, p_payload -> 'result')
  returning id into v_log;

  -- AI 작문(e)은 한 번 쓰면 끝. 빈칸(c)은 5문장을 돌아가며 다시 쓴다
  update public.quiz_items
     set used_at = now(), status = case when type = 'compose_ai' then 'used' else status end
   where id = v_item;

  if v_session is not null then
    update public.quiz_sessions set
      seen_count     = seen_count + 1,
      composed_count = composed_count + case when v_type like 'compose%' then 1 else 0 end,
      correct_count  = correct_count + case when v_correct then 1 else 0 end
    where id = v_session and user_id = p_user_id;
  end if;

  return v_log;
end;
$$;
