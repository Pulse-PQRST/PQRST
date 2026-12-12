-- =============================================================================
-- RPC v1 — 여러 테이블을 한 번에 쓰는 묶음 (schema.md §5, §6 "v1에 없는 것")
--   apply_confirm         검토 확정·재저장·자동 저장 (service_role: /confirm, analyze)
--   apply_review          퀴즈 한 문제 결과 (service_role: /grade)
--   today_quiz            오늘의 퀴즈 문제 목록 (앱)
--   complete_quiz_session 퀴즈 완료 → 집계·streak (앱)
--   add_sense             9-4 뜻 직접 추가 (앱)
-- FSRS 계산(ts-fsrs)은 Edge Function이 하고, 여기서는 받은 카드 상태를 그대로 쓴다.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- apply_confirm(p_user_id, p_payload) → { items: [{expression_id, expression, outcome, senses:[…]}] }
--   payload 모양은 supabase/functions/_shared/confirm.ts의 ConfirmPayload
--   outcome: new(새 표현) · new_sense(같은 표현의 새 뜻, F7 "새 뜻이 추가됐어요") · resaved(같은 뜻, F7 "이미 저장된 표현이에요.")
-- -----------------------------------------------------------------------------
create or replace function public.apply_confirm(p_user_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_capture      uuid := (p_payload ->> 'capture_id')::uuid;
  v_lang         text := p_payload ->> 'lang';
  v_source       text := p_payload ->> 'source';
  v_source_app   text := p_payload ->> 'source_app';
  v_item         jsonb;
  v_sense        jsonb;
  v_qi           jsonb;
  v_expr_id      uuid;
  v_expr_new     boolean;
  v_sense_id     uuid;
  v_context_id   uuid;
  v_card_id      uuid;
  v_new_senses   integer;
  v_senses_out   jsonb;
  v_items_out    jsonb := '[]'::jsonb;
  v_edited       integer := 0;
  v_manual       integer := 0;
  v_resaved      integer := 0;
begin
  if not exists (select 1 from public.captures where id = v_capture and user_id = p_user_id) then
    raise exception 'capture_not_found' using errcode = 'P0002';
  end if;

  for v_item in select value from jsonb_array_elements(p_payload -> 'items') loop
    v_expr_id := null;
    v_expr_new := false;
    v_new_senses := 0;
    v_senses_out := '[]'::jsonb;

    -- 1) 표현: 매칭된 기존 뜻이 있으면 그 표현, 없으면 norm_key로 찾고, 없으면 만든다
    select s.expression_id into v_expr_id
      from jsonb_array_elements(v_item -> 'senses') x
      join public.senses s on s.id = (x.value ->> 'matched_sense_id')::uuid
      join public.expressions e on e.id = s.expression_id
     where s.user_id = p_user_id and s.deleted_at is null and e.deleted_at is null and e.lang = v_lang
     limit 1;

    if v_expr_id is null then
      select id into v_expr_id from public.expressions
       where user_id = p_user_id and lang = v_lang and deleted_at is null
         and norm_key = public.normalize_expression(coalesce(nullif(v_item ->> 'base_form', ''), v_item ->> 'expression'));
    end if;

    if v_expr_id is null then
      insert into public.expressions (user_id, lang, text, base_form)
      values (p_user_id, v_lang, v_item ->> 'expression', nullif(v_item ->> 'base_form', ''))
      returning id into v_expr_id;
      v_expr_new := true;
    else
      update public.expressions set updated_at = now() where id = v_expr_id;
    end if;

    -- 2) 뜻마다: 기존 뜻이면 문맥 +1 · Again / 새 뜻이면 뜻·문맥·카드·문제
    for v_sense in select value from jsonb_array_elements(v_item -> 'senses') loop
      v_sense_id := null;
      if v_sense ->> 'matched_sense_id' is not null then
        select id into v_sense_id from public.senses
         where id = (v_sense ->> 'matched_sense_id')::uuid and user_id = p_user_id
           and expression_id = v_expr_id and deleted_at is null;
      end if;

      if v_sense_id is not null then
        insert into public.contexts (sense_id, expression_id, user_id, sentence, source, capture_id, source_app)
        values (v_sense_id, v_expr_id, p_user_id, v_item ->> 'sentence', v_source, v_capture, v_source_app);

        select id into v_card_id from public.cards where sense_id = v_sense_id and user_id = p_user_id;
        if v_card_id is not null and v_sense -> 'resave' is not null and jsonb_typeof(v_sense -> 'resave') = 'object'
           and (v_sense -> 'resave' ->> 'card_id')::uuid = v_card_id then
          update public.cards c set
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
          from (select v_sense -> 'resave' -> 'card' as r) x
          where c.id = v_card_id;
          insert into public.review_logs (user_id, card_id, rating, judged_by, fsrs_log)
          values (p_user_id, v_card_id, 1, 'resave', v_sense -> 'resave' -> 'log');
        end if;

        v_resaved := v_resaved + 1;
        insert into public.events (user_id, name, props)
        values (p_user_id, 'resave_detected', jsonb_build_object('capture_id', v_capture, 'sense_id', v_sense_id));
        v_senses_out := v_senses_out || jsonb_build_object(
          'sense_id', v_sense_id, 'meaning', (select meaning from public.senses where id = v_sense_id), 'outcome', 'resaved');
      else
        insert into public.senses (expression_id, user_id, meaning, pos, cefr_level, article, created_by)
        values (v_expr_id, p_user_id, v_sense ->> 'meaning', v_sense ->> 'pos', v_sense ->> 'cefr_level',
                v_sense ->> 'article', case when (v_item ->> 'manual')::boolean then 'user' else 'ai' end)
        returning id into v_sense_id;

        insert into public.contexts (sense_id, expression_id, user_id, sentence, source, capture_id, source_app)
        values (v_sense_id, v_expr_id, p_user_id, v_item ->> 'sentence', v_source, v_capture, v_source_app)
        returning id into v_context_id;

        insert into public.cards (sense_id, user_id) values (v_sense_id, p_user_id);

        for v_qi in select value from jsonb_array_elements(coalesce(v_sense -> 'quiz_items', '[]'::jsonb)) loop
          insert into public.quiz_items (sense_id, user_id, type, context_id, prompt, accepted_answers, model_answer)
          values (
            v_sense_id, p_user_id, v_qi ->> 'type',
            case when (v_qi ->> 'uses_context')::boolean then v_context_id end,
            coalesce(v_qi -> 'prompt', '{}'::jsonb),
            coalesce(array(select jsonb_array_elements_text(v_qi -> 'accepted_answers')), '{}'),
            v_qi ->> 'model_answer'
          );
        end loop;

        v_new_senses := v_new_senses + 1;
        v_senses_out := v_senses_out || jsonb_build_object(
          'sense_id', v_sense_id, 'meaning', v_sense ->> 'meaning', 'outcome', 'new');
      end if;
    end loop;

    -- 3) 후보 상태
    if v_item ->> 'candidate_id' is not null then
      update public.candidates
         set state = 'saved', edited = coalesce((v_item ->> 'edited')::boolean, false)
       where id = (v_item ->> 'candidate_id')::uuid and user_id = p_user_id and capture_id = v_capture;
    end if;
    if coalesce((v_item ->> 'edited')::boolean, false) then v_edited := v_edited + 1; end if;
    if coalesce((v_item ->> 'manual')::boolean, false) then v_manual := v_manual + 1; end if;

    v_items_out := v_items_out || jsonb_build_object(
      'expression_id', v_expr_id,
      'expression', (select text from public.expressions where id = v_expr_id),
      'outcome', case when v_expr_new then 'new' when v_new_senses > 0 then 'new_sense' else 'resaved' end,
      'senses', v_senses_out);
  end loop;

  -- 4) 검토 끝 (앱에서 확정): 나머지 후보는 버림, 검토 시각
  if coalesce((p_payload ->> 'discard_others')::boolean, false) then
    update public.candidates set state = 'discarded'
     where capture_id = v_capture and user_id = p_user_id and state = 'pending';
  end if;
  if coalesce((p_payload ->> 'mark_reviewed')::boolean, false) then
    update public.captures set reviewed_at = now() where id = v_capture and user_id = p_user_id;
  end if;

  -- H2 지표 (plan.md §9)
  insert into public.events (user_id, name, props)
  values (p_user_id, 'review_confirmed', jsonb_build_object(
    'capture_id', v_capture, 'items', jsonb_array_length(v_items_out), 'edited', v_edited,
    'manual_added', v_manual, 'resaved', v_resaved, 'auto', not coalesce((p_payload ->> 'mark_reviewed')::boolean, false)));

  return jsonb_build_object('items', v_items_out);
end;
$$;


-- -----------------------------------------------------------------------------
-- apply_review(p_user_id, p_payload) → review_logs.id
--   payload: { card_id, quiz_item_id, session_id, rating, is_correct, judged_by, answer_text,
--              feedback, fsrs_log, latency_ms, card: {due, stability, …} }
-- -----------------------------------------------------------------------------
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

  -- AI 문제(c·e)는 한 번 쓰면 끝, 나머지는 다시 쓸 수 있다
  update public.quiz_items
     set used_at = now(), status = case when type in ('cloze_ai','compose_ai') then 'used' else status end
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


-- -----------------------------------------------------------------------------
-- 문제 유형 고르기 (은석 1차 댓글 a~e): 카드가 익숙할수록 어려운 유형
--   New → 플래시카드 / Learning·Relearning → 빈칸 / Review → 빈칸·작문을 번갈아
-- -----------------------------------------------------------------------------
create or replace function public.quiz_type_rank(p_state smallint, p_reps integer, p_type text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_state = 0 then
      case p_type when 'flashcard' then 0 when 'cloze_saved' then 1 else 5 end
    when p_state in (1, 3) then
      case p_type when 'cloze_saved' then 0 when 'cloze_ai' then 1 when 'flashcard' then 2 else 4 end
    when p_reps % 3 = 0 then
      case p_type when 'compose_ai' then 0 when 'compose_saved' then 1 when 'cloze_ai' then 2
                  when 'cloze_saved' then 3 else 4 end
    when p_reps % 3 = 1 then
      case p_type when 'cloze_ai' then 0 when 'cloze_saved' then 1 when 'compose_ai' then 2
                  when 'compose_saved' then 3 else 4 end
    else
      case p_type when 'cloze_saved' then 0 when 'compose_saved' then 1 when 'cloze_ai' then 2
                  when 'compose_ai' then 3 else 4 end
  end
$$;


-- -----------------------------------------------------------------------------
-- today_quiz(p_limit) → [{quiz_item_id, card_id, type, prompt, expression, meaning, article, context, …}]
--   지금 학습 언어의, 지금까지 due가 된 카드마다 문제 1개. RLS 그대로 (security invoker)
-- -----------------------------------------------------------------------------
create or replace function public.today_quiz(p_limit integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with due as (
    select c.id as card_id, c.sense_id, c.state, c.reps, c.due,
           s.meaning, s.article, e.id as expression_id, e.text as expression, e.base_form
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
           'expression', coalesce(d.base_form, d.expression), 'meaning', d.meaning, 'article', d.article,
           'context', (select sentence from public.contexts x where x.sense_id = d.sense_id order by saved_at desc limit 1),
           'card_state', d.state) order by d.due), '[]'::jsonb)
    from due d
    cross join lateral (
      select qi.* from public.quiz_items qi
       where qi.sense_id = d.sense_id and qi.status = 'ready'
       order by public.quiz_type_rank(d.state, d.reps, qi.type), qi.used_at nulls first, qi.created_at
       limit 1
    ) q
$$;


-- -----------------------------------------------------------------------------
-- complete_quiz_session(p_session_id) → {seen_count, composed_count, correct_count, streak_days}
--   streak: 같은 날 두 번째부터는 그대로, 어제 했으면 +1, 아니면 1 (freeze는 MVP에서 안 씀)
-- -----------------------------------------------------------------------------
create or replace function public.complete_quiz_session(p_session_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_s      public.quiz_sessions;
  v_streak integer;
  v_first  boolean;
begin
  update public.quiz_sessions set completed_at = coalesce(completed_at, now())
   where id = p_session_id and user_id = (select auth.uid())
  returning * into v_s;
  if v_s.id is null then
    raise exception 'session_not_found' using errcode = 'P0002';
  end if;

  update public.profiles p set
    streak_days = case
      when p.last_study_date = v_s.local_date then p.streak_days
      when p.last_study_date = v_s.local_date - 1 then p.streak_days + 1
      else 1 end,
    last_study_date = greatest(coalesce(p.last_study_date, v_s.local_date), v_s.local_date)
  where p.id = (select auth.uid())
  returning streak_days into v_streak;

  v_first := not exists (
    select 1 from public.quiz_sessions
     where user_id = v_s.user_id and local_date = v_s.local_date and completed_at is not null and id <> v_s.id);

  insert into public.events (user_id, name, props)
  values (v_s.user_id, 'quiz_completed', jsonb_build_object(
    'session_id', v_s.id, 'local_date', v_s.local_date, 'seen', v_s.seen_count,
    'composed', v_s.composed_count, 'correct', v_s.correct_count, 'first_today', v_first));

  return jsonb_build_object('seen_count', v_s.seen_count, 'composed_count', v_s.composed_count,
                            'correct_count', v_s.correct_count, 'streak_days', v_streak);
end;
$$;


-- -----------------------------------------------------------------------------
-- add_sense(p_expression_id, p_meaning) → sense id   (9-4 뜻 직접 추가: 뜻 + 카드 + 플래시카드)
-- -----------------------------------------------------------------------------
create or replace function public.add_sense(p_expression_id uuid, p_meaning text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_expr  public.expressions;
  v_sense uuid;
begin
  if coalesce(btrim(p_meaning), '') = '' then
    raise exception 'empty_meaning' using errcode = '22023';
  end if;
  select * into v_expr from public.expressions
   where id = p_expression_id and user_id = (select auth.uid()) and deleted_at is null;
  if v_expr.id is null then
    raise exception 'expression_not_found' using errcode = 'P0002';
  end if;

  insert into public.senses (expression_id, user_id, meaning, created_by)
  values (v_expr.id, v_expr.user_id, left(btrim(p_meaning), 200), 'user')
  returning id into v_sense;
  insert into public.cards (sense_id, user_id) values (v_sense, v_expr.user_id);
  insert into public.quiz_items (sense_id, user_id, type, prompt)
  values (v_sense, v_expr.user_id, 'flashcard',
          jsonb_build_object('front', coalesce(v_expr.base_form, v_expr.text), 'back', left(btrim(p_meaning), 200)));
  return v_sense;
end;
$$;


-- -----------------------------------------------------------------------------
-- 권한: apply_*는 service_role만 (Edge Function), 나머지는 로그인 사용자
-- -----------------------------------------------------------------------------
revoke execute on function public.apply_confirm(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.apply_review(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_confirm(uuid, jsonb) to service_role;
grant execute on function public.apply_review(uuid, jsonb) to service_role;

revoke execute on function public.today_quiz(integer) from public, anon;
revoke execute on function public.complete_quiz_session(uuid) from public, anon;
revoke execute on function public.add_sense(uuid, text) from public, anon;
grant execute on function public.today_quiz(integer) to authenticated;
grant execute on function public.complete_quiz_session(uuid) to authenticated;
grant execute on function public.add_sense(uuid, text) to authenticated;
grant execute on function public.quiz_type_rank(smallint, integer, text) to authenticated, service_role;
