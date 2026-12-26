-- 하루 덱 (docs/bugfix-plan.md PR 7-1)
--   오늘 남은 문제 = min(목표 - 오늘 끝낸 카드, 오늘 풀 카드). 홈·퀴즈·결과·연속학습·알림이 모두 이 값을 쓴다
--   - 끝낸 카드: 오늘 채점했고, 그중 플래시카드 '오늘 다시'가 아닌 것이 있는 카드. 틀린 빈칸·작문도 끝낸 것이다. 같은 카드는 한 번만 센다
--   - 풀 카드: 기한이 오늘 안이고 끝내지 않은 카드. 끝낸 카드를 빼므로 학습 단계(state 1, 3)도 날짜로 본다
--   - 새 카드 자리: 하루 덱은 목표의 20% 이상, 추가 학습은 10%
--   - 연속학습은 문제를 채점할 때마다 확인한다
-- 문서: docs/schema.md §4

-- 추가 학습에서 '오늘 다시'만 누른 카드가 오늘 덱을 늘리지 않게 구분한다
alter table public.quiz_sessions add column mode text not null default 'today' check (mode in ('today', 'extra'));

create index if not exists review_logs_session_idx on public.review_logs (session_id) where session_id is not null;

-- 쓸 날짜. 앱이 준 기기 날짜가 서버의 오늘과 하루 넘게 다르거나 없으면 서버가 아는 사용자 날짜
create function public.study_date(p_tz text, p_date date)
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  v_today date;
begin
  begin
    v_today := (now() at time zone coalesce(p_tz, 'Asia/Seoul'))::date;
  exception when invalid_parameter_value then
    v_today := (now() at time zone 'Asia/Seoul')::date;
  end;
  return case when p_date between v_today - 1 and v_today + 1 then p_date else v_today end;
end;
$$;

-- 카드마다 그날의 상태. 지운 뜻·표현은 뺀다
--   due_today: 오늘 덱에 넣을 카드 · postponed: 하루 덱에서 '오늘 다시'만 누른 카드 · finished: 오늘 끝낸 카드 · last_wrong: 오늘 마지막으로 틀렸거나 '오늘 다시'
create function public.study_cards(p_user uuid, p_date date, p_lang text)
returns table (card_id uuid, sense_id uuid, lang text, state smallint, due timestamptz,
               due_today boolean, postponed boolean, finished boolean, last_wrong boolean, has_item boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with day as (
    select public.local_day_end(p.timezone, d.d) as ends, d.d
      from public.profiles p
     cross join lateral (select coalesce(p_date, public.study_date(p.timezone, null)) as d) d
     where p.id = p_user
  ), today as (
    select rl.card_id,
           bool_or(not (rl.judged_by = 'self' and rl.rating = 1)) as finished,
           bool_or(qs.mode = 'today') as in_deck,
           (array_agg(rl.is_correct is false or (rl.judged_by = 'self' and rl.rating = 1) order by rl.created_at desc, rl.id desc))[1] as last_wrong
      from public.quiz_sessions qs
      join public.review_logs rl on rl.session_id = qs.id
     where qs.user_id = p_user and qs.local_date = (select d from day)
     group by rl.card_id
  )
  select c.id, c.sense_id, e.lang, c.state, c.due,
         case when t.card_id is null then c.due < day.ends else not t.finished and t.in_deck end,
         t.card_id is not null and not t.finished and t.in_deck,
         coalesce(t.finished, false),
         coalesce(t.last_wrong, false),
         exists (select 1 from public.quiz_items qi where qi.sense_id = c.sense_id and qi.status = 'ready')
    from public.cards c
    join public.senses s on s.id = c.sense_id and s.deleted_at is null
    join public.expressions e on e.id = s.expression_id and e.deleted_at is null
   cross join day
    left join today t on t.card_id = c.id
   where c.user_id = p_user and (p_lang is null or e.lang = p_lang)
$$;

-- 그날의 목표와 남은 문제. 끝낸 카드는 모든 언어를 합치고, 풀 카드는 지금 언어만 센다
create function public.study_goal(p_user uuid, p_date date)
returns table (goal integer, done integer, fresh_done integer, open integer, remaining integer, goal_met boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with p as (
    select pr.quiz_size::integer as goal, pr.target_lang, pr.last_study_date from public.profiles pr where pr.id = p_user
  ), logs as (
    select rl.card_id,
           bool_or(not (rl.judged_by = 'self' and rl.rating = 1)) as finished,
           bool_or(rl.fsrs_log -> 'before' ->> 'state' = '0') as was_new
      from public.quiz_sessions qs
      join public.review_logs rl on rl.session_id = qs.id
     where qs.user_id = p_user and qs.local_date = p_date
     group by rl.card_id
  ), n as (
    select (select count(*) from logs where finished)::integer as done,
           (select count(*) from logs where was_new)::integer as fresh_done,
           (select count(*) from public.study_cards(p_user, p_date, p.target_lang) c where c.due_today and c.has_item)::integer as open
      from p
  )
  select p.goal, n.done, n.fresh_done, n.open,
         least(greatest(p.goal - n.done, 0), n.open),
         -- 풀 카드가 처음부터 없는 날은 추가 학습 한 문제로 채운다. 이미 채운 날은 카드를 더 저장해도 채운 날이다
         n.done >= p.goal or (n.open = 0 and n.done > 0) or coalesce(p.last_study_date >= p_date, false)
    from p, n
$$;

-- 하루 덱의 카드와 순서: 미룬 카드 → 밀린 복습(기한 순) 사이에 새 카드를 고르게
create function public.pick_today(p_user uuid, p_limit integer, p_date date)
returns table (card_id uuid, state smallint, pos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select pr.target_lang, public.study_date(pr.timezone, p_date) as d from public.profiles pr where pr.id = p_user
  ), g as (
    select g.*, least(g.remaining, greatest(1, least(coalesce(p_limit, 20), 50))) as r
      from me cross join lateral public.study_goal(p_user, me.d) g
  ), c as (
    select x.card_id, x.state, x.grp, row_number() over (partition by x.grp order by x.due, x.card_id) as rn
      from (select k.*, case when k.postponed then 0 when k.state = 0 then 2 else 1 end as grp
              from me cross join lateral public.study_cards(p_user, me.d, me.target_lang) k
             where k.due_today and k.has_item) x
  ), have as (
    select count(*) filter (where grp = 0) as post, count(*) filter (where grp = 1) as rev, count(*) filter (where grp = 2) as fresh from c
  ), a as (
    select least(h.post, g.r) as post, g.r - least(h.post, g.r) as r, h.rev, h.fresh,
           greatest(ceil(g.goal * 0.2) - g.fresh_done, 0) as quota
      from g, have h
  ), take as (
    select a.post, least(a.fresh, greatest(least(a.quota, a.r), a.r - a.rev)) as fresh, a.r from a
  ), n as (
    select t.post, t.fresh, t.r - t.fresh as rev from take t
  )
  select c.card_id, c.state,
         row_number() over (order by case c.grp when 0 then -1 when 1 then (c.rn - 0.5) / n.rev else (c.rn - 0.5) / n.fresh end, c.grp, c.rn)
    from c, n
   where c.rn <= case c.grp when 0 then n.post when 1 then n.rev else n.fresh end
$$;

-- 추가 학습의 카드와 순서: 오늘 틀린 카드 → 밀린 카드 → 기한 전 카드, 새 카드 10%. 오늘 맞힌 카드는 뺀다
create function public.pick_extra(p_user uuid, p_limit integer, p_date date)
returns table (card_id uuid, state smallint, pos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select pr.target_lang, public.study_date(pr.timezone, p_date) as d,
           greatest(1, least(coalesce(p_limit, 20), 50)) as r from public.profiles pr where pr.id = p_user
  ), c as (
    select x.card_id, x.state, x.fresh, row_number() over (partition by x.fresh order by x.tier, x.due, x.card_id) as rn
      from (select k.*, k.state = 0 as fresh, case when k.last_wrong then 0 when k.due_today then 1 else 2 end as tier
              from me cross join lateral public.study_cards(p_user, me.d, me.target_lang) k
             where k.has_item and (not k.finished or k.last_wrong)) x
  ), n as (
    select me.r, count(c.card_id) filter (where not c.fresh) as rev, count(c.card_id) filter (where c.fresh) as fresh
      from me left join c on true group by me.r
  ), take as (
    select n.r, least(n.fresh, greatest(greatest(1, round(n.r * 0.1)), n.r - n.rev)) as fresh from n
  )
  select c.card_id, c.state,
         row_number() over (order by (c.rn - 0.5) / (case when c.fresh then t.fresh else t.r - t.fresh end), c.fresh, c.rn)
    from c, take t
   where c.rn <= case when c.fresh then t.fresh else t.r - t.fresh end
$$;

-- 그날 목표를 채웠으면 연속학습을 갱신한다. 채점(apply_review)과 세션 완료가 같이 쓴다
create function public.mark_study_day(p_user uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.profiles;
begin
  select * into v_p from public.profiles where id = p_user for update;
  -- 이미 채운 날이거나, 기기 시계가 앞서가서 모레 뒤의 날짜면 그대로
  if v_p.id is null or p_date is null or v_p.last_study_date >= p_date
     or p_date > public.study_date(v_p.timezone, null) + 1 then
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

do $$
declare f text;
begin
  foreach f in array array['study_date(text, date)', 'study_cards(uuid, date, text)', 'study_goal(uuid, date)',
                           'pick_today(uuid, integer, date)', 'pick_extra(uuid, integer, date)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    -- RLS로 자기 행만 보인다
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;
revoke execute on function public.mark_study_day(uuid, date) from public, anon, authenticated;
grant execute on function public.mark_study_day(uuid, date) to service_role;

-- 앱 홈·결과·알림이 보는 오늘 상태
--   overdue는 덱에 다 못 넣은 것까지 합친 밀린 카드 수, extra는 추가 학습으로 풀 카드가 있는지
create function public.today_status(p_date date default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
           'goal', g.goal, 'done', g.done, 'remaining', g.remaining, 'goal_met', g.goal_met, 'overdue', g.open,
           'fresh', (select count(*) from public.pick_today(p.id, 50, d.d) t where t.state = 0),
           'extra', exists (select 1 from public.pick_extra(p.id, 1, d.d)))
    from public.profiles p
   cross join lateral (select public.study_date(p.timezone, p_date) as d) d
   cross join lateral public.study_goal(p.id, d.d) g
   where p.id = (select auth.uid())
$$;
revoke execute on function public.today_status(date) from public, anon;
grant execute on function public.today_status(date) to authenticated;

-- 이름과 돌려주는 모양은 그대로라 옛 앱도 새 덱을 받는다. p_date는 기기 날짜
drop function public.today_quiz(integer);
create function public.today_quiz(p_limit integer default 20, p_date date default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'quiz_item_id', q.id, 'card_id', c.id, 'sense_id', c.sense_id, 'type', q.type,
           'prompt', q.prompt, 'model_answer', q.model_answer,
           'expression', coalesce(e.base_form, e.text), 'meaning', s.meaning,
           'grammar', s.grammar, 'article', s.grammar ->> 'article', 'reading', s.reading, 'tip', s.tip,
           'context', x.sentence, 'context_translation', x.translation,
           'form', case when q.type = 'flashcard' then public.sentence_form(c.sense_id, coalesce(x.sentence, q.prompt ->> 'example')) end,
           'card_state', c.state) order by p.pos), '[]'::jsonb)
    from public.pick_today((select auth.uid()), p_limit, p_date) p
    join public.cards c on c.id = p.card_id
    join public.senses s on s.id = c.sense_id
    join public.expressions e on e.id = s.expression_id
    cross join lateral public.pick_quiz_item(c.sense_id, c.state, c.reps, c.stability) q
    left join lateral (
      select ctx.sentence, ctx.translation from public.contexts ctx
       where ctx.sense_id = c.sense_id and ctx.sentence is not null
       order by ctx.saved_at desc limit 1
    ) x on true
$$;
revoke execute on function public.today_quiz(integer, date) from public, anon;
grant execute on function public.today_quiz(integer, date) to authenticated;

drop function public.extra_quiz(integer);
create function public.extra_quiz(p_limit integer default 20, p_date date default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'quiz_item_id', q.id, 'card_id', c.id, 'sense_id', c.sense_id, 'type', q.type,
           'prompt', q.prompt, 'model_answer', q.model_answer,
           'expression', coalesce(e.base_form, e.text), 'meaning', s.meaning,
           'grammar', s.grammar, 'article', s.grammar ->> 'article', 'reading', s.reading, 'tip', s.tip,
           'context', x.sentence, 'context_translation', x.translation,
           'form', case when q.type = 'flashcard' then public.sentence_form(c.sense_id, coalesce(x.sentence, q.prompt ->> 'example')) end,
           'card_state', c.state) order by p.pos), '[]'::jsonb)
    from public.pick_extra((select auth.uid()), p_limit, p_date) p
    join public.cards c on c.id = p.card_id
    join public.senses s on s.id = c.sense_id
    join public.expressions e on e.id = s.expression_id
    cross join lateral public.pick_quiz_item(c.sense_id, c.state, c.reps, c.stability) q
    left join lateral (
      select ctx.sentence, ctx.translation from public.contexts ctx
       where ctx.sense_id = c.sense_id and ctx.sentence is not null
       order by ctx.saved_at desc limit 1
    ) x on true
$$;
revoke execute on function public.extra_quiz(integer, date) from public, anon;
grant execute on function public.extra_quiz(integer, date) to authenticated;

-- MCP도 같은 기준 (오늘 끝낸 카드는 빼고, 문제가 없는 카드는 넣는다)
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
    select c.card_id, c.sense_id, c.state, c.due, c.lang,
           s.meaning, s.grammar, s.reading, s.tip, e.text as expression, e.base_form, e.kind
      from public.study_cards((select auth.uid()), null, null) c
      join public.senses s on s.id = c.sense_id
      join public.expressions e on e.id = s.expression_id
     where c.due_today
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
    -- 문제를 푸는 순간 오늘 목표를 확인한다. 결과 화면까지 가지 않고 나가도 연속학습이 이어진다
    perform public.mark_study_day(p_user_id, (select local_date from public.quiz_sessions where id = v_session and user_id = p_user_id));
  end if;

  return v_log;
end;
$$;

-- 연속학습은 이미 채점할 때 갱신됐다. 여기서는 완료 시각·이벤트·레벨을 맡고, 옛 기록만 있는 경우를 위해 한 번 더 확인한다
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
  v_level    jsonb;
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
  perform public.mark_study_day(v_uid, v_s.local_date);
  select * into v_p from public.profiles where id = v_uid;
  select * into v_g from public.study_goal(v_uid, v_s.local_date);

  v_first := not exists (
    select 1 from public.quiz_sessions
     where user_id = v_s.user_id and local_date = v_s.local_date and completed_at is not null and id <> v_s.id);

  insert into public.events (user_id, name, props)
  values (v_s.user_id, 'quiz_completed', jsonb_build_object(
    'session_id', v_s.id, 'local_date', v_s.local_date, 'seen', v_s.seen_count,
    'composed', v_s.composed_count, 'correct', v_s.correct_count, 'first_today', v_first,
    'solved_today', v_g.done, 'goal', v_g.goal, 'goal_met', v_g.goal_met));

  if v_p.target_lang is not null then
    v_level := public.evaluate_level(v_uid, v_p.target_lang);
  end if;

  return jsonb_build_object('seen_count', v_s.seen_count, 'composed_count', v_s.composed_count,
                            'correct_count', v_s.correct_count, 'streak_days', v_p.streak_days, 'remaining', v_g.remaining,
                            'solved_today', v_g.done, 'goal', v_g.goal, 'goal_met', v_g.goal_met,
                            'level', coalesce(v_level, jsonb_build_object('changed', false)));
end;
$$;
