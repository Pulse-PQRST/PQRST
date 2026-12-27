-- '오늘 끝낸 카드' 규칙과 퀴즈에 보내는 모양을 한 곳에 둔다. 돌려주는 값은 그대로다
--   전에는 study_cards와 study_goal이 같은 규칙을, today_quiz와 extra_quiz가 같은 쿼리를 따로 갖고 있었다
-- 문서: docs/schema.md §4

-- 그날 채점한 카드마다. 새 카드인지와 '끝냈다'의 뜻은 여기서만 정한다
--   finished: 플래시카드 '오늘 다시'가 아닌 채점이 있다. 틀린 빈칸·작문도 끝낸 것이다 · in_deck: 하루 덱에서 풀었다 (추가 학습이 아니라)
--   was_new: 처음 푼 카드 · last_wrong: 마지막에 틀렸거나 '오늘 다시'
create function public.study_logs(p_user uuid, p_date date)
returns table (card_id uuid, finished boolean, in_deck boolean, was_new boolean, last_wrong boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.card_id, bool_or(not l.again), bool_or(l.mode = 'today'), bool_or(l.was_new),
         (array_agg(l.is_correct is false or l.again order by l.created_at desc, l.id desc))[1]
    from (select rl.id, rl.card_id, rl.created_at, rl.is_correct, qs.mode,
                 rl.judged_by = 'self' and rl.rating = 1 as again,
                 rl.fsrs_log -> 'before' ->> 'state' = '0' as was_new
            from public.quiz_sessions qs
            join public.review_logs rl on rl.session_id = qs.id
           where qs.user_id = p_user and qs.local_date = p_date) l
   group by l.card_id
$$;

-- 고른 카드를 그 순서대로, 앱의 퀴즈 화면이 받는 모양으로. 문제가 없는 카드는 뺀다
create function public.quiz_cards(p_card_ids uuid[])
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
    from unnest(p_card_ids) with ordinality p(card_id, pos)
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

do $$
declare f text;
begin
  foreach f in array array['study_logs(uuid, date)', 'quiz_cards(uuid[])'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    -- RLS로 자기 행만 보인다
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

create or replace function public.today_quiz(p_limit integer default 20, p_date date default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.quiz_cards(array(select p.card_id from public.pick_today((select auth.uid()), p_limit, p_date) p order by p.pos))
$$;

create or replace function public.extra_quiz(p_limit integer default 20, p_date date default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select public.quiz_cards(array(select p.card_id from public.pick_extra((select auth.uid()), p_limit, p_date) p order by p.pos))
$$;

-- 카드마다 그날의 상태. 지운 뜻·표현은 뺀다
--   due_today: 오늘 덱에 넣을 카드 · postponed: 하루 덱에서 '오늘 다시'만 누른 카드 · finished·last_wrong: study_logs
create or replace function public.study_cards(p_user uuid, p_date date, p_lang text)
returns table (card_id uuid, sense_id uuid, lang text, state smallint, due timestamptz,
               due_today boolean, postponed boolean, finished boolean, last_wrong boolean, has_item boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with day as (
    select d.d, public.local_day_end(p.timezone, d.d) as ends
      from public.profiles p
     cross join lateral (select coalesce(p_date, public.study_date(p.timezone, null)) as d) d
     where p.id = p_user
  ), today as (
    select l.*, not l.finished and l.in_deck as postponed from day cross join lateral public.study_logs(p_user, day.d) l
  )
  select c.id, c.sense_id, e.lang, c.state, c.due,
         -- 오늘 푼 카드는 기한이 아니라 미뤘는지로 정한다
         coalesce(t.postponed, c.due < day.ends),
         coalesce(t.postponed, false),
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

-- 그날의 목표와 남은 문제. 끝낸 카드는 모든 언어를 합치고, 풀 카드(open)는 지금 언어만 센다
create or replace function public.study_goal(p_user uuid, p_date date)
returns table (goal integer, done integer, fresh_done integer, open integer, remaining integer, goal_met boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select pr.quiz_size::integer as goal, pr.target_lang, pr.last_study_date from public.profiles pr where pr.id = p_user
  ), solved as (
    select (count(*) filter (where l.finished))::integer as done, (count(*) filter (where l.was_new))::integer as fresh_done
      from public.study_logs(p_user, p_date) l
  ), waiting as (
    select count(*)::integer as open
      from me cross join lateral public.study_cards(p_user, p_date, me.target_lang) c
     where c.due_today and c.has_item
  )
  select me.goal, s.done, s.fresh_done, w.open,
         least(greatest(me.goal - s.done, 0), w.open),
         -- 풀 카드가 처음부터 없는 날은 추가 학습 한 문제로 채운다. 이미 채운 날은 카드를 더 저장해도 채운 날이다
         s.done >= me.goal or (w.open = 0 and s.done > 0) or coalesce(me.last_study_date >= p_date, false)
    from me, solved s, waiting w
$$;

-- 하루 덱의 카드와 순서: 미룬 카드 → 밀린 복습(기한 순) 사이에 새 카드를 고르게
create or replace function public.pick_today(p_user uuid, p_limit integer, p_date date)
returns table (card_id uuid, state smallint, pos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select pr.target_lang, public.study_date(pr.timezone, p_date) as d from public.profiles pr where pr.id = p_user
  ), goal as (
    -- size: 이번에 낼 수. 새 카드는 목표의 20%에서 오늘 푼 새 카드를 뺀 만큼(fresh_quota) 자리를 보장한다
    select least(g.remaining, greatest(1, least(coalesce(p_limit, 20), 50))) as size,
           greatest(ceil(g.goal * 0.2) - g.fresh_done, 0) as fresh_quota
      from me cross join lateral public.study_goal(p_user, me.d) g
  ), cards as (
    -- grp: 0 미룬 카드 · 1 밀린 복습 · 2 새 카드. rn: 그 안의 순서
    select x.card_id, x.state, x.grp, row_number() over (partition by x.grp order by x.due, x.card_id) as rn
      from (select k.*, case when k.postponed then 0 when k.state = 0 then 2 else 1 end as grp
              from me cross join lateral public.study_cards(p_user, me.d, me.target_lang) k
             where k.due_today and k.has_item) x
  ), have as (
    select count(*) filter (where grp = 0) as postponed, count(*) filter (where grp = 1) as reviews,
           count(*) filter (where grp = 2) as fresh
      from cards
  ), room as (
    -- 미룬 카드를 먼저 넣고 남는 자리
    select least(h.postponed, g.size) as postponed, g.size - least(h.postponed, g.size) as free from have h, goal g
  ), take as (
    -- 새 카드는 보장한 만큼. 복습이 모자라면 그 자리까지
    select r.postponed, r.free, least(h.fresh, greatest(least(g.fresh_quota, r.free), r.free - h.reviews)) as fresh
      from room r, have h, goal g
  ), n as (
    select t.postponed, t.free - t.fresh as reviews, t.fresh from take t
  )
  select c.card_id, c.state,
         -- 복습과 새 카드를 각각 0~1에 고르게 놓고 합친다
         row_number() over (order by case c.grp when 0 then -1 when 1 then (c.rn - 0.5) / n.reviews else (c.rn - 0.5) / n.fresh end, c.grp, c.rn)
    from cards c, n
   where c.rn <= case c.grp when 0 then n.postponed when 1 then n.reviews else n.fresh end
$$;

-- 추가 학습의 카드와 순서: 오늘 틀린 카드 → 밀린 카드 → 기한 전 카드, 새 카드 10%. 오늘 맞힌 카드는 뺀다
create or replace function public.pick_extra(p_user uuid, p_limit integer, p_date date)
returns table (card_id uuid, state smallint, pos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select pr.target_lang, public.study_date(pr.timezone, p_date) as d,
           greatest(1, least(coalesce(p_limit, 20), 50)) as size
      from public.profiles pr where pr.id = p_user
  ), cards as (
    -- tier: 0 오늘 틀린 카드 · 1 밀린 카드 · 2 기한 전 카드. rn: 복습과 새 카드 각각의 순서
    select x.card_id, x.state, x.fresh, row_number() over (partition by x.fresh order by x.tier, x.due, x.card_id) as rn
      from (select k.*, k.state = 0 as fresh, case when k.last_wrong then 0 when k.due_today then 1 else 2 end as tier
              from me cross join lateral public.study_cards(p_user, me.d, me.target_lang) k
             where k.has_item and (not k.finished or k.last_wrong)) x
  ), have as (
    select count(*) filter (where not fresh) as reviews, count(*) filter (where fresh) as fresh from cards
  ), take as (
    -- 새 카드는 10%(적어도 하나). 복습이 모자라면 그 자리까지
    select me.size, least(h.fresh, greatest(greatest(1, round(me.size * 0.1)), me.size - h.reviews)) as fresh from me, have h
  ), n as (
    select t.size - t.fresh as reviews, t.fresh from take t
  )
  select c.card_id, c.state,
         row_number() over (order by (c.rn - 0.5) / (case when c.fresh then n.fresh else n.reviews end), c.fresh, c.rn)
    from cards c, n
   where c.rn <= case when c.fresh then n.fresh else n.reviews end
$$;
