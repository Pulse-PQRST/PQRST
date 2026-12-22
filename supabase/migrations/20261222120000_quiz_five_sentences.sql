-- 뜻마다 새 문장 5개, 익숙해지면 새 문장으로 출제
--   전: 저장한 문장 문제가 계속 다시 나와서 문장을 외워 맞히게 됐다.
--   후: 외우는 동안에는 저장한 문장, 익숙해지면(복습 단계이고 기억 안정도 7일 이상) AI가 만든 새 문장을 돌아가며 낸다.
--       틀리면 안정도가 떨어져 저장한 문장으로 돌아간다.
-- 문서: docs/schema.md

-- 카드가 새 문장을 볼 만큼 익숙한지. 안정도(stability)는 FSRS가 계산한, 기억이 90% 남아 있을 날수
create or replace function public.card_is_familiar(p_state smallint, p_stability double precision)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_state = 2 and coalesce(p_stability, 0) >= 7
$$;
revoke execute on function public.card_is_familiar(smallint, double precision) from public, anon;
grant execute on function public.card_is_familiar(smallint, double precision) to authenticated, service_role;

-- 문제 유형 고르기 (작을수록 먼저)
--   New → 플래시카드 / Learning·Relearning → 저장 문장 빈칸
--   Review → 저장 문장으로 빈칸·작문 번갈아 → 익숙해지면 새 문장 빈칸 두 번에 새 작문 한 번
--   저장 문장이 없는 뜻(직접 추가, 원문에 없던 뜻)은 익숙해지기 전에도 새 문장 빈칸을 쓴다
create or replace function public.quiz_type_rank(p_state smallint, p_reps integer, p_type text, p_familiar boolean)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_state = 0 then
      case p_type when 'flashcard' then 0 when 'cloze_saved' then 1 when 'cloze_ai' then 2 else 5 end
    when p_state in (1, 3) then
      case p_type when 'cloze_saved' then 0 when 'cloze_ai' then 1 when 'flashcard' then 2 else 4 end
    when p_familiar and p_reps % 3 = 0 then
      case p_type when 'compose_ai' then 0 when 'cloze_ai' then 1 when 'compose_saved' then 2 when 'cloze_saved' then 3 else 4 end
    when p_familiar then
      case p_type when 'cloze_ai' then 0 when 'compose_ai' then 1 when 'cloze_saved' then 2 when 'compose_saved' then 3 else 4 end
    when p_reps % 2 = 0 then
      case p_type when 'compose_saved' then 0 when 'cloze_saved' then 1 when 'cloze_ai' then 2 when 'compose_ai' then 3 else 4 end
    else
      case p_type when 'cloze_saved' then 0 when 'compose_saved' then 1 when 'cloze_ai' then 2 when 'compose_ai' then 3 else 4 end
  end
$$;
revoke execute on function public.quiz_type_rank(smallint, integer, text, boolean) from public, anon;
grant execute on function public.quiz_type_rank(smallint, integer, text, boolean) to authenticated, service_role;

-- 뜻 하나에서 지금 낼 문제 1개. today_quiz·extra_quiz가 같이 쓴다 (RLS 그대로)
--   익숙해지기 전의 cloze_ai는 늘 첫 문장(prompt.n이 가장 작은 것), 그 밖에는 덜 최근에 낸 것부터
create or replace function public.pick_quiz_item(
  p_sense_id uuid, p_state smallint, p_reps integer, p_stability double precision)
returns setof public.quiz_items
language sql
stable
security invoker
set search_path = ''
as $$
  select qi.*
    from public.quiz_items qi
   where qi.sense_id = p_sense_id and qi.status = 'ready'
   order by public.quiz_type_rank(p_state, p_reps, qi.type, public.card_is_familiar(p_state, p_stability)),
            case when qi.type = 'cloze_ai' and not public.card_is_familiar(p_state, p_stability) then null else qi.used_at end nulls first,
            qi.created_at, qi.prompt -> 'n', qi.id
   limit 1
$$;
revoke execute on function public.pick_quiz_item(uuid, smallint, integer, double precision) from public, anon;
grant execute on function public.pick_quiz_item(uuid, smallint, integer, double precision) to authenticated;

-- today_quiz — 문제 고르기만 pick_quiz_item으로 바꿈. 돌려주는 모양은 같다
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
       and c.due <= now()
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
    from due d
    cross join lateral public.pick_quiz_item(d.sense_id, d.state, d.reps, d.stability) q
    left join lateral (
      select ctx.sentence, ctx.translation from public.contexts ctx
       where ctx.sense_id = d.sense_id and ctx.sentence is not null
       order by ctx.saved_at desc limit 1
    ) x on true
$$;
revoke execute on function public.today_quiz(integer) from public, anon;
grant execute on function public.today_quiz(integer) to authenticated;

-- extra_quiz — 문제 고르기만 pick_quiz_item으로 바꿈. 돌려주는 모양은 같다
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
    cross join lateral public.pick_quiz_item(d.sense_id, d.state, d.reps, d.stability) q
    left join lateral (
      select ctx.sentence, ctx.translation from public.contexts ctx
       where ctx.sense_id = d.sense_id and ctx.sentence is not null
       order by ctx.saved_at desc limit 1
    ) x on true
$$;
revoke execute on function public.extra_quiz(integer) from public, anon;
grant execute on function public.extra_quiz(integer) to authenticated;

-- apply_review — AI 빈칸을 한 번 쓰고 버리지 않는다. 나머지는 같다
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
  r         jsonb := p_payload -> 'card';
begin
  select qi.type into v_type
    from public.quiz_items qi join public.cards c on c.sense_id = qi.sense_id
   where qi.id = v_item and c.id = v_card and qi.user_id = p_user_id and c.user_id = p_user_id;
  if v_type is null then
    raise exception 'quiz_item_not_found' using errcode = 'P0002';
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

  insert into public.review_logs (user_id, card_id, quiz_item_id, session_id, rating, is_correct, judged_by,
                                  judge_status, answer_text, feedback, fsrs_log, latency_ms)
  values (p_user_id, v_card, v_item, v_session, (p_payload ->> 'rating')::smallint, v_correct,
          p_payload ->> 'judged_by', 'done', left(p_payload ->> 'answer_text', 500), p_payload -> 'feedback',
          p_payload -> 'fsrs_log', (p_payload ->> 'latency_ms')::integer)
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
revoke execute on function public.apply_review(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_review(uuid, jsonb) to service_role;

-- 이미 풀어서 버려 둔 AI 빈칸도 다시 쓴다. 5개가 안 되는 뜻은 다음에 풀 때 /grade가 채운다
update public.quiz_items set status = 'ready' where type = 'cloze_ai' and status = 'used';

drop function public.quiz_type_rank(smallint, integer, text);
