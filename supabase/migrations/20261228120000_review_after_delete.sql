-- 채점은 몇 초 걸린다(작문은 퀴즈를 나와도 계속된다). 그사이 표현을 지우거나 뜻을 고쳤을 때
--   1) 지운 표현의 답과 피드백을 다시 남기지 않는다
--   2) 뜻을 고쳐 빼 둔(retired) AI 작문을 'used'로 바꾸지 않는다
CREATE OR REPLACE FUNCTION public.apply_review(p_user_id uuid, p_payload jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_card    uuid := (p_payload ->> 'card_id')::uuid;
  v_item    uuid := (p_payload ->> 'quiz_item_id')::uuid;
  v_session uuid := nullif(p_payload ->> 'session_id', '')::uuid;
  v_type    text;
  v_correct boolean := (p_payload ->> 'is_correct')::boolean;
  v_log     uuid;
  v_request uuid := nullif(p_payload ->> 'request_id', '')::uuid;
  v_deleted boolean;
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

  -- 채점하는 사이 지운 뜻이면 점수와 날짜만 남긴다 (senses_purge가 남기는 것과 같다).
  -- 줄을 잠가 두면 이 순간에 지우는 것은 기록이 들어간 뒤에 지워져서, 답도 같이 비워진다
  select s.deleted_at is not null into v_deleted
    from public.senses s join public.cards c on c.sense_id = s.id
   where c.id = v_card
     for share of s;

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
          p_payload ->> 'judged_by', 'done',
          case when not v_deleted then left(p_payload ->> 'answer_text', 500) end,
          case when not v_deleted then p_payload -> 'feedback' end,
          p_payload -> 'fsrs_log', (p_payload ->> 'latency_ms')::integer,
          v_request, case when not v_deleted then p_payload -> 'result' end)
  returning id into v_log;

  -- AI 작문(e)은 한 번 쓰면 끝. 빈칸(c)은 5문장을 돌아가며 다시 쓴다.
  -- 채점하는 사이 뜻을 고쳐 빼 둔 작문은 그대로 둔다. 'used'가 되면 새 뜻의 작문을 만들지 않는다
  update public.quiz_items
     set used_at = now(), status = case when type = 'compose_ai' and status = 'ready' then 'used' else status end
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
$function$;
