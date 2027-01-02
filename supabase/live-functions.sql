-- 지금 살아 있는 DB 함수 모음 (읽기용). 고칠 때는 새 마이그레이션을 쓰고 이 파일을 다시 만든다
--   만드는 법: supabase/scripts/live-functions.sql

CREATE OR REPLACE FUNCTION public.add_deck(p_lang text, p_level text, p_topics text[] DEFAULT NULL::text[], p_skip_owned boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c_topics constant text[] := array['daily','travel','work','media'];
  v_uid   uuid := (select auth.uid());
  v_topics text[];
  v_from  text[];
  v_n     integer := 0;
  v_expr  uuid;
  v_sense uuid;
  v_ctx   uuid;
  v_first text;
  d       public.deck_cards;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  -- 고른 주제를 고정 순서로, 중복 없이. 하나라도 모르는 주제이거나 덱이 없으면 아무것도 넣지 않는다
  select coalesce(array_agg(x order by array_position(c_topics, x)), '{}') into v_topics
    from (select distinct unnest(p_topics) as x) u;
  -- 고르지 않았으면 모든 주제를 섞는다
  v_from := case when v_topics = '{}' then c_topics else v_topics end;
  if exists (select 1 from unnest(v_from) as w(x)
              where array_position(c_topics, w.x) is null
                 or not exists (select 1 from public.deck_cards dc where dc.lang = p_lang and dc.level = p_level and dc.topic = w.x)) then
    raise exception 'deck_not_found' using errcode = 'P0002';
  end if;

  -- 주제를 번갈아 앞에서부터 30개. 주제마다 가진 수가 달라도 번갈아 나오게 남은 것끼리 순서를 매긴다
  for d in
    select * from public.deck_cards dc
     where dc.lang = p_lang and dc.level = p_level
       and dc.topic = any (v_from)
       and not (p_skip_owned and public.owns_deck_card(v_uid, dc.lang, dc.expression, dc.reading, dc.meaning))
     order by row_number() over (partition by dc.topic order by dc.position), array_position(c_topics, dc.topic)
     limit 30
  loop
    continue when public.owns_deck_card(v_uid, d.lang, d.expression, d.reading, d.meaning);
    -- 덱 표현의 태그는 덱에 정해 둔 것만. AI가 붙이지 않게 auto_tagged_at을 채운다
    insert into public.expressions (user_id, lang, text, kind, auto_tagged_at)
    values (v_uid, d.lang, d.expression, d.kind, now())
    on conflict (user_id, lang, norm_key) where deleted_at is null do nothing
    returning id into v_expr;
    continue when v_expr is null;
    insert into public.expression_tags (expression_id, tag_id, user_id, source)
    select v_expr, t.id, v_uid, 'deck' from public.tags t where t.key = 'deck' or t.key = any (d.tags);

    insert into public.senses (expression_id, user_id, meaning, pos, cefr_level, grammar, reading, created_by)
    values (v_expr, v_uid, d.meaning, d.pos, d.level, d.grammar, d.reading, 'deck')
    returning id into v_sense;

    v_first := replace(d.sentences -> 0 ->> 'sentence', '___', d.sentences -> 0 ->> 'answer');
    insert into public.contexts (sense_id, user_id, sentence, translation, source)
    values (v_sense, v_uid, v_first, d.sentences -> 0 ->> 'translation', 'deck')
    returning id into v_ctx;

    insert into public.cards (sense_id, user_id, due)
    values (v_sense, v_uid, now() + (v_n / 10) * interval '1 day' + v_n * interval '1 millisecond' - interval '1 second');

    -- 저장(confirm.ts buildQuizItems)과 같은 모양
    insert into public.quiz_items (sense_id, user_id, type, context_id, prompt, accepted_answers, model_answer) values
      (v_sense, v_uid, 'flashcard', null,
       jsonb_strip_nulls(jsonb_build_object(
         -- l'eau처럼 아포스트로피로 끝나는 관사는 붙인다
         'front', coalesce((d.grammar ->> 'article') || case when d.grammar ->> 'article' ~ '[''’]$' then '' else ' ' end, '') || d.expression,
         'back', d.meaning, 'hint', v_first, 'reading', d.reading,
         'furigana', d.sentences -> 0 -> 'furigana_full')), '{}', null),
      (v_sense, v_uid, 'compose_saved', v_ctx,
       jsonb_build_object('instruction', format('''%s''(%s)를 넣어 문장을 하나 만들어 보세요.', d.expression, d.meaning), 'context', v_first),
       '{}', v_first),
      (v_sense, v_uid, 'compose_ai', null,
       jsonb_build_object('instruction', d.compose ->> 'prompt', 'hint', d.expression || ' — ' || d.meaning),
       '{}', d.compose ->> 'model_answer');
    -- 첫 문장은 저장 문장 빈칸, 나머지는 새 문장 빈칸
    insert into public.quiz_items (sense_id, user_id, type, context_id, prompt, accepted_answers, model_answer)
    select v_sense, v_uid, case when s.n = 1 then 'cloze_saved' else 'cloze_ai' end, case when s.n = 1 then v_ctx end,
           jsonb_build_object('sentence', s.v ->> 'sentence', 'translation', s.v ->> 'translation', 'hint', d.meaning)
             || case when s.v ? 'furigana' then jsonb_build_object('furigana', s.v -> 'furigana') else '{}'::jsonb end
             || case when s.v ? 'translation_marks' then jsonb_build_object('translation_marks', s.v -> 'translation_marks') else '{}'::jsonb end
             || case when s.n > 1 then jsonb_build_object('n', s.n - 2) else '{}'::jsonb end,
           array(select jsonb_array_elements_text(s.v -> 'accepted')), s.v ->> 'answer'
      from jsonb_array_elements(d.sentences) with ordinality as s(v, n);
    v_n := v_n + 1;
  end loop;

  insert into public.events (user_id, name, props)
  values (v_uid, 'deck_added', jsonb_build_object('lang', p_lang, 'level', p_level, 'topics', to_jsonb(v_topics), 'added', v_n));
  return v_n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.add_sense(p_expression_id uuid, p_meaning text, p_example text DEFAULT NULL::text, p_replacing uuid[] DEFAULT '{}'::uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid     uuid := (select auth.uid());
  v_expr    public.expressions;
  v_sense   uuid;
  v_meaning text := left(btrim(coalesce(p_meaning, '')), 200);
  v_example text := nullif(left(btrim(coalesce(p_example, '')), 500), '');
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if v_meaning = '' then
    raise exception 'empty_meaning' using errcode = '22023';
  end if;
  select * into v_expr from public.expressions
   where id = p_expression_id and user_id = v_uid and deleted_at is null;
  if v_expr.id is null then
    raise exception 'expression_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.senses s
              where s.expression_id = v_expr.id and s.deleted_at is null
                and s.id <> all (coalesce(p_replacing, '{}'))
                and public.meaning_parts(s.meaning) && public.meaning_parts(v_meaning)) then
    raise exception 'sense_exists' using errcode = '23505';
  end if;

  insert into public.senses (expression_id, user_id, meaning, created_by)
  values (v_expr.id, v_uid, v_meaning, 'user')
  returning id into v_sense;
  insert into public.cards (sense_id, user_id) values (v_sense, v_uid);
  insert into public.quiz_items (sense_id, user_id, type, prompt)
  values (v_sense, v_uid, 'flashcard',
          jsonb_build_object('front', coalesce(v_expr.base_form, v_expr.text), 'back', v_meaning)
          || case when v_example is not null then jsonb_build_object('hint', v_example) else '{}'::jsonb end);
  if v_example is not null then
    insert into public.contexts (sense_id, user_id, sentence, source)
    values (v_sense, v_uid, v_example, 'manual');
  end if;
  return v_sense;
end;
$function$;

CREATE OR REPLACE FUNCTION public.apply_auto_tags(p_user_id uuid, p_items jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  i jsonb;
begin
  for i in select value from jsonb_array_elements(p_items) loop
    update public.expressions set auto_tagged_at = now()
     where id = (i ->> 'expression_id')::uuid and user_id = p_user_id and auto_tagged_at is null;
    continue when not found;
    insert into public.expression_tags (expression_id, tag_id, user_id, source)
    select (i ->> 'expression_id')::uuid, t.id, p_user_id, 'ai' from public.tags t where t.key in (select jsonb_array_elements_text(i -> 'keys'))
    on conflict do nothing;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.apply_confirm(p_user_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_in_context   boolean;
  v_sentence     text;
  v_translation  text;
  v_truncated    boolean;
  v_kind         text;
begin
  if not exists (select 1 from public.captures where id = v_capture and user_id = p_user_id) then
    raise exception 'capture_not_found' using errcode = 'P0002';
  end if;

  for v_item in select value from jsonb_array_elements(p_payload -> 'items') loop
    v_expr_id := null;
    v_expr_new := false;
    v_new_senses := 0;
    v_senses_out := '[]'::jsonb;
    v_truncated := coalesce((v_item ->> 'is_truncated')::boolean, false);
    v_kind := nullif(v_item ->> 'kind', '');
    if v_kind not in ('word','phrase','idiom') then v_kind := null; end if;

    -- 1) 표현: 매칭된 기존 뜻이 있으면 그 표현, 없으면 norm_key, match_key 순으로 찾고, 없으면 만든다
    select s.expression_id into v_expr_id
      from jsonb_array_elements(v_item -> 'senses') x
      join public.senses s on s.id = (x.value ->> 'matched_sense_id')::uuid
      join public.expressions e on e.id = s.expression_id
     where s.user_id = p_user_id and e.user_id = p_user_id
       and s.deleted_at is null and e.deleted_at is null and e.lang = v_lang
     limit 1;

    if v_expr_id is null then
      select id into v_expr_id from public.expressions
       where user_id = p_user_id and lang = v_lang and deleted_at is null
         and norm_key = public.normalize_expression(coalesce(nullif(v_item ->> 'base_form', ''), v_item ->> 'expression'));
    end if;

    -- 표기만 다른 것(low-key = lowkey). 여러 개면 먼저 저장한 것
    if v_expr_id is null then
      select id into v_expr_id from public.expressions
       where user_id = p_user_id and lang = v_lang and deleted_at is null
         and match_key = public.expression_match_key(v_lang, coalesce(nullif(v_item ->> 'base_form', ''), v_item ->> 'expression'))
       order by created_at, id limit 1;
    end if;

    if v_expr_id is null then
      insert into public.expressions (user_id, lang, text, base_form, kind)
      values (p_user_id, v_lang, v_item ->> 'expression', nullif(v_item ->> 'base_form', ''), v_kind)
      returning id into v_expr_id;
      v_expr_new := true;
    else
      update public.expressions set updated_at = now(), kind = coalesce(kind, v_kind) where id = v_expr_id;
    end if;

    -- 2) 뜻마다: 기존 뜻이면 문맥 +1 · Again / 새 뜻이면 뜻·문맥·카드·문제
    for v_sense in select value from jsonb_array_elements(v_item -> 'senses') loop
      v_sense_id := null;
      v_in_context := coalesce((v_sense ->> 'in_context')::boolean, true);
      v_sentence := case when v_in_context then v_item ->> 'sentence' end;
      v_translation := case when v_in_context then v_item ->> 'translation' end;
      if v_sense ->> 'matched_sense_id' is not null then
        select id into v_sense_id from public.senses
         where id = (v_sense ->> 'matched_sense_id')::uuid and user_id = p_user_id
           and expression_id = v_expr_id and deleted_at is null;
      end if;

      if v_sense_id is not null then
        insert into public.contexts (sense_id, user_id, sentence, translation, is_truncated, source, capture_id, source_app)
        values (v_sense_id, p_user_id, v_sentence, v_translation, v_truncated and v_sentence is not null,
                v_source, v_capture, v_source_app);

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
        insert into public.senses (expression_id, user_id, meaning, pos, cefr_level, grammar, reading, tip, created_by)
        values (v_expr_id, p_user_id, v_sense ->> 'meaning', v_sense ->> 'pos',
                case when v_sense ->> 'cefr_level' in ('A1','A2','B1','B2','C1','C2') then v_sense ->> 'cefr_level' end,
                case when jsonb_typeof(v_sense -> 'grammar') = 'object' then v_sense -> 'grammar' else '{}'::jsonb end,
                nullif(v_sense ->> 'reading', ''), nullif(v_sense ->> 'tip', ''),
                case when (v_item ->> 'manual')::boolean then 'user' else 'ai' end)
        returning id into v_sense_id;

        insert into public.contexts (sense_id, user_id, sentence, translation, is_truncated, source, capture_id, source_app)
        values (v_sense_id, p_user_id, v_sentence, v_translation, v_truncated and v_sentence is not null,
                v_source, v_capture, v_source_app)
        returning id into v_context_id;

        insert into public.cards (sense_id, user_id) values (v_sense_id, p_user_id);

        for v_qi in select value from jsonb_array_elements(coalesce(v_sense -> 'quiz_items', '[]'::jsonb)) loop
          -- 문장이 없거나 잘린 문맥은 저장 문맥 문제(uses_context)를 만들지 않음
          continue when (v_qi ->> 'uses_context')::boolean and (v_sentence is null or v_truncated);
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
$function$;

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

CREATE OR REPLACE FUNCTION public.auth_email_taken(p_email text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from auth.users where lower(email) = lower(btrim(p_email)))
$function$;

CREATE OR REPLACE FUNCTION public.capture_in_use(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.contexts x
      join public.senses s      on s.id = x.sense_id and s.deleted_at is null
      join public.expressions e on e.id = s.expression_id and e.deleted_at is null
     where x.capture_id = p_id);
$function$;

CREATE OR REPLACE FUNCTION public.capture_limit_reached(p_user_id uuid, p_image boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.captures_purge()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_used boolean;
begin
  if old.purged_at is not null and old.dismissed_at is not null and new.dismissed_at is null then
    raise exception 'already_deleted' using errcode = 'P0002';
  end if;
  if new.purged_at is null and (new.dismissed_at is null or old.dismissed_at is not null) then
    return new;
  end if;
  -- 분석 중에 지웠으면 분석이 끝날 때 다시 들어오는 내용도 여기서 지워진다
  new.purged_at  := coalesce(new.purged_at, now());
  new.raw_text   := null;
  new.llm_output := null;
  new.source_app := null;
  -- 자동 저장된 표현이 남아 있으면 그 후보는 둔다. 상세 화면과 퀴즈가 예문에 나온 형태를 여기서 찾는다
  v_used := public.capture_in_use(new.id);
  update public.candidates
     set expression = '', base_form = null, senses = '[]', tags = null, quiz_seed = null,
         context_sentence = null, context_translation = null
   where capture_id = new.id and expression <> '' and not (v_used and state = 'saved');
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.card_is_familiar(p_state smallint, p_stability double precision)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select p_state = 2 and coalesce(p_stability, 0) >= 7
$function$;

CREATE OR REPLACE FUNCTION public.check_app_insert_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid  uuid := auth.uid();
  v_over boolean;
begin
  if tg_table_name = 'events' then
    -- 계정은 여러 개 만들 수 있어서 전체도 본다
    select (select count(*) from public.events where user_id = v_uid and created_at > now() - interval '1 day') > 1000
        or (select count(*) from public.events where created_at > now() - interval '1 day') > 20000 into v_over;
  elsif tg_table_name = 'feedback' then
    select (select count(*) from public.feedback where user_id = v_uid and created_at > now() - interval '1 day') > 30
        or (select count(*) from public.feedback where created_at > now() - interval '1 day') > 2000 into v_over;
  else
    -- quiz_sessions. started_at은 앱이 정할 수 있다. local_date는 서버 날짜와 하루 안이다 (quiz_session_date)
    select count(*) > 300 into v_over
      from public.quiz_sessions where user_id = v_uid and local_date >= current_date - 1;
  end if;
  if v_over then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.check_capture_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform pg_advisory_xact_lock(hashtext('public.captures'), hashtext(new.user_id::text));
  if public.capture_limit_reached(new.user_id, new.source in ('share_image', 'in_app_image')) then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.check_import_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform pg_advisory_xact_lock(hashtext('public.captures'), hashtext(new.user_id::text));
  if (select count(*) from public.captures
       where user_id = new.user_id and source = 'llm_import' and created_at > now() - interval '1 day') >= 200 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.check_request()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
begin
  if coalesce(v_claims ->> 'client_id', '') = '' then
    return;
  end if;
  if current_setting('request.path', true) is distinct from '/rpc/review_due' then
    raise sqlstate 'PT403' using message = 'oauth_token_not_allowed';  -- PostgREST가 HTTP 403으로 바꾼다
  end if;
  if not public.oauth_session_active((v_claims ->> 'sub')::uuid, (v_claims ->> 'client_id')::uuid, (v_claims ->> 'session_id')::uuid) then
    raise sqlstate 'PT403' using message = 'oauth_disconnected';
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.claim_push(p_limit integer)
 RETURNS TABLE(subscription_id bigint, endpoint text, p256dh text, auth text, title text, body text, kind text, copy text)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  delete from public.push_queue q
   where (q.sent_at is null and q.send_at < now() - interval '30 minutes') or q.sent_at < now() - interval '7 days';
  return query
  with due as (
    select q.id from public.push_queue q
     where q.sent_at is null and q.send_at <= now()
     order by q.send_at, q.id
     limit p_limit
       for update skip locked
  ), hit as (
    update public.push_queue q set sent_at = now() from due where q.id = due.id
    returning q.user_id, q.title, q.body, q.kind, q.copy
  )
  select s.id, s.endpoint, s.p256dh, s.auth, h.title, h.body, h.kind, h.copy
    from hit h join public.push_subscriptions s on s.user_id = h.user_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.complete_quiz_session(p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.confirm_with_tags(p_user_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_out  jsonb := public.apply_confirm(p_user_id, p_payload);
  v_expr uuid;
  v_new  boolean;
  v_item record;
begin
  for v_item in
    select x.value -> 'tags' as tags, v_out -> 'items' -> (x.n::integer - 1) as saved
      from jsonb_array_elements(p_payload -> 'items') with ordinality x(value, n)
     where jsonb_typeof(x.value -> 'tags') = 'array'
  loop
    v_expr := (v_item.saved ->> 'expression_id')::uuid;
    v_new := v_item.saved ->> 'outcome' = 'new';
    insert into public.expression_tags (expression_id, tag_id, user_id, source)
    select v_expr, t.id, p_user_id, r.value ->> 'source'
      from jsonb_array_elements(v_item.tags) r
      join public.tags t on (t.key = r.value ->> 'ref' and t.key <> 'deck')
                         or (t.user_id = p_user_id and t.id::text = r.value ->> 'ref')
     where v_new or r.value ->> 'source' = 'user'
    on conflict do nothing;
    if v_new then
      update public.expressions set auto_tagged_at = now() where id = v_expr;
    end if;
  end loop;
  return v_out;
end;
$function$;

CREATE OR REPLACE FUNCTION public.connected_app_uris()
 RETURNS TABLE(client_id uuid, redirect_uris text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.id, c.redirect_uris::text
    from auth.oauth_clients c
   where exists (select 1 from auth.oauth_consents o
                  where o.client_id = c.id and o.user_id = (select auth.uid()) and o.revoked_at is null)
$function$;

CREATE OR REPLACE FUNCTION public.create_capture_token(p_label text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid   uuid := auth.uid();
  v_token text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.capture_tokens'), hashtext(v_uid::text));
  if (select count(*) from public.capture_tokens where user_id = v_uid and created_at > now() - interval '1 day') >= 50 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  -- gen_random_uuid()는 CSPRNG 기반 122bit → 두 개 이어서 244bit
  v_token := 'pqc_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.capture_tokens (user_id, token_hash, label)
  values (v_uid, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), left(p_label, 40));
  return v_token;
end;
$function$;

CREATE OR REPLACE FUNCTION public.delete_push_subscription(p_endpoint text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where user_id = v_uid and endpoint = p_endpoint;
  if not exists (select 1 from public.push_subscriptions where user_id = v_uid) then
    delete from public.push_queue where user_id = v_uid and sent_at is null;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.deleted_blank()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_table_name = 'senses' then
    if new.deleted_at is null then
      if old.meaning = '' then raise exception 'already_deleted' using errcode = 'P0002'; end if;
      return new;
    end if;
    new.meaning := '';
    new.grammar := '{}';
    new.reading := null;
    new.tip     := null;
  else
    if new.deleted_at is null then
      if old.text = '' then raise exception 'already_deleted' using errcode = 'P0002'; end if;
      return new;
    end if;
    new.text      := '';
    new.base_form := null;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.evaluate_level(p_user_id uuid, p_lang text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c_levels   constant text[] := array['A1','A2','B1','B2','C1','C2'];
  v_cfg      jsonb;
  v_ul       public.user_languages;
  v_cur      integer;
  v_min      integer;
  v_max      integer;
  v_window   integer;
  v_total    integer;
  v_since    integer;
  v_n        integer;
  v_acc      numeric;
  v_hard_n   integer;
  v_hard_acc numeric;
  v_easy     numeric;
  v_to       integer;
  v_reason   text;
begin
  select value into v_cfg from public.app_settings where key = 'adaptive_level';
  v_cfg := coalesce(v_cfg, '{}'::jsonb);

  select * into v_ul from public.user_languages where user_id = p_user_id and lang = p_lang;
  if v_ul.user_id is null or not v_ul.level_auto then
    return jsonb_build_object('changed', false, 'reason', 'not_auto');
  end if;

  v_cur    := array_position(c_levels, v_ul.level);
  v_min    := array_position(c_levels, coalesce(v_cfg ->> 'min_level', 'A1'));
  v_max    := array_position(c_levels, coalesce(v_cfg ->> 'max_level', 'B2'));
  v_window := coalesce((v_cfg ->> 'window')::integer, 30);

  -- 이 언어의 채점 기록 (플래시카드 자가 평가·재저장 제외) — 한 번에 집계
  with graded as (
    select rl.created_at, rl.is_correct, array_position(c_levels, s.cefr_level) as cefr,
           row_number() over (order by rl.created_at desc, rl.id desc) as rn
      from public.review_logs rl
      join public.cards c       on c.id = rl.card_id and c.user_id = rl.user_id
      join public.senses s      on s.id = c.sense_id
      join public.expressions e on e.id = s.expression_id
     where rl.user_id = p_user_id and e.lang = p_lang
       and rl.judged_by in ('rule', 'llm') and rl.is_correct is not null
  )
  select count(*),
         count(*) filter (where v_ul.level_changed_at is not null and created_at > v_ul.level_changed_at),
         count(*) filter (where rn <= v_window),
         avg(is_correct::int) filter (where rn <= v_window),
         count(*) filter (where rn <= v_window and cefr >= v_cur),
         avg(is_correct::int) filter (where rn <= v_window and cefr >= v_cur)
    into v_total, v_since, v_n, v_acc, v_hard_n, v_hard_acc
    from graded;

  if v_total < coalesce((v_cfg ->> 'min_graded')::integer, 20) then
    return jsonb_build_object('changed', false, 'reason', 'not_enough_data', 'graded', v_total);
  end if;

  -- 쿨다운: 마지막 변경 뒤 N일 + 새 채점 N개
  if v_ul.level_changed_at is not null then
    if now() - v_ul.level_changed_at < make_interval(days => coalesce((v_cfg ->> 'cooldown_days')::integer, 7))
       or v_since < coalesce((v_cfg ->> 'cooldown_graded')::integer, 20) then
      return jsonb_build_object('changed', false, 'reason', 'cooldown', 'graded_since', v_since);
    end if;
  end if;

  -- 최근 확정한 후보 중 '쉬운 단어'를 펼쳐 저장한 비율 (이 언어)
  select avg(k.is_easy::int) into v_easy
    from (select k.is_easy from public.candidates k
            join public.captures cp on cp.id = k.capture_id and cp.user_id = k.user_id
           where k.user_id = p_user_id and cp.lang = p_lang and k.state = 'saved'
           order by k.updated_at desc
           limit coalesce((v_cfg ->> 'easy_window')::integer, 20)) k;

  if v_acc >= coalesce((v_cfg ->> 'up_accuracy')::numeric, 0.85)
     and v_hard_n >= coalesce((v_cfg ->> 'up_hard_min')::integer, 10)
     and v_hard_acc >= coalesce((v_cfg ->> 'up_hard_accuracy')::numeric, 0.75)
     and v_cur < v_max then
    v_to := v_cur + 1; v_reason := 'up';
  elsif v_cur > v_min and (
          v_acc < coalesce((v_cfg ->> 'down_accuracy')::numeric, 0.50)
          or (v_acc < coalesce((v_cfg ->> 'down_soft_accuracy')::numeric, 0.70)
              and coalesce(v_easy, 0) >= coalesce((v_cfg ->> 'down_easy_ratio')::numeric, 0.30))) then
    v_to := v_cur - 1; v_reason := 'down';
  else
    return jsonb_build_object('changed', false, 'reason', 'stay', 'accuracy', round(v_acc, 3), 'graded', v_n);
  end if;

  update public.user_languages set level = c_levels[v_to], level_changed_at = now()
   where user_id = p_user_id and lang = p_lang;
  insert into public.events (user_id, name, props)
  values (p_user_id, 'level_changed', jsonb_build_object(
    'lang', p_lang, 'from', v_ul.level, 'to', c_levels[v_to], 'reason', 'auto', 'direction', v_reason,
    'accuracy', round(v_acc, 3)));

  return jsonb_build_object('changed', true, 'reason', v_reason, 'from', v_ul.level, 'to', c_levels[v_to],
                            'accuracy', round(v_acc, 3), 'graded', v_n);
end;
$function$;

CREATE OR REPLACE FUNCTION public.expression_match_key(p_lang text, p_text text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  with a as (select replace(public.normalize_expression(p_text), '’', '''') as k),
  -- 영어 re-는 하이픈으로 뜻을 가른다 (re-sign ≠ resign)
  b as (select case when p_lang = 'en' and k like 're-%' then k
                    else regexp_replace(k, '(?<=\S)[-‐‑](?=\S)', '', 'g') end as k from a)
  select case
    -- 부정관사는 떼지 않는다. un poco와 poco는 뜻이 다르다
    when p_lang = 'es' then regexp_replace(k, '^(el|la|los|las) (?=\S)', '')
    when p_lang = 'fr' then regexp_replace(k, '^((le|la|les) (?=\S)|l''(?=\S))', '')
    when p_lang = 'en' and k like '% %' then
      regexp_replace(k, '(^|(?<= ))(my|your|his|her|its|our|their)(?= |$)', 'one''s', 'g')
    else k
  end from b
$function$;

CREATE OR REPLACE FUNCTION public.expressions_purge()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.senses set deleted_at = coalesce(deleted_at, now()) where expression_id = new.id and meaning <> '';
  delete from public.expression_tags where expression_id = new.id;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.extra_quiz(p_limit integer DEFAULT 20, p_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select public.quiz_cards(array(select p.card_id from public.pick_extra((select auth.uid()), p_limit, p_date) p order by p.pos))
$function$;

CREATE OR REPLACE FUNCTION public.find_owned_senses(p_user_id uuid, p_lang text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', public.expression_match_key(p_lang, i.v ->> 'text'),
      'owned', (
        select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'senses', x.senses) order by o.rank, e.created_at, e.id), '[]')
          from public.owned_expressions(p_user_id, p_lang, i.v ->> 'text',
                 array(select jsonb_array_elements_text(coalesce(i.v -> 'readings', '[]')))) o
          join public.expressions e on e.id = o.expression_id
          cross join lateral (
            select jsonb_agg(jsonb_build_object('id', s.id, 'meaning', s.meaning) order by s.created_at, s.id) as senses
              from public.senses s where s.expression_id = e.id and s.deleted_at is null) x
         where x.senses is not null)) order by i.n), '[]')
    from jsonb_array_elements(p_items) with ordinality as i(v, n)
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_topic_decks(p_lang text, p_level text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('topic', x.topic, 'total', x.total, 'have', x.have)
                            order by array_position(array['daily','travel','work','media'], x.topic)), '[]'::jsonb)
    from (
      select d.topic, count(*) as total, count(*) filter (where public.owns_deck_card(
               (select auth.uid()), d.lang, d.expression, d.reading, d.meaning)) as have
        from public.deck_cards d
       where d.lang = p_lang and d.level = p_level and d.topic in ('daily','travel','work','media')
       group by d.topic
    ) x
$function$;

CREATE OR REPLACE FUNCTION public.llm_budget_status()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'spent_usd', coalesce((select sum(cost_usd) from public.llm_calls
                            where created_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')), 0),
    'budget_usd', (select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end
                     from public.app_settings where key = 'llm_daily_budget_usd'))
$function$;

CREATE OR REPLACE FUNCTION public.llm_calls_set_cost()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.llm_limit_exempt(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from auth.users u
                  where u.id = p_user_id and u.raw_app_meta_data ->> 'role' in ('admin', 'dev'))
$function$;

CREATE OR REPLACE FUNCTION public.llm_price(p_model text, p_day date)
 RETURNS llm_prices
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p from public.llm_prices p
   order by (p.model = p_model and p.effective_from <= p_day) desc,
            case when p.model = p_model and p.effective_from <= p_day then p.effective_from end desc nulls last,
            p.output desc, p.input desc
   limit 1
$function$;

CREATE OR REPLACE FUNCTION public.llm_reserve(p_user_id uuid, p_model text, p_input_tokens integer, p_output_tokens integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_user_id is not null
     and exists (select 1 from public.profiles where id = p_user_id and ai_consent_at is null) then
    return jsonb_build_object('hold', null, 'blocked', 'consent');
  end if;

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
$function$;

CREATE OR REPLACE FUNCTION public.local_day_end(p_tz text, p_date date DEFAULT NULL::date)
 RETURNS timestamp with time zone
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.log_install_events(p_install_id uuid, p_events jsonb DEFAULT '[]'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.mark_study_day(p_user uuid, p_date date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_p public.profiles;
  v_today date;
begin
  select * into v_p from public.profiles where id = p_user for update;
  v_today := public.study_date(v_p.timezone, null);
  -- 이미 채운 날이거나, 서버의 오늘과 하루 넘게 다른 날짜면 그대로
  if v_p.id is null or p_date is null or v_p.last_study_date >= p_date
     or p_date not between v_today - 1 and v_today + 1 then
    return;
  end if;
  if (select g.goal_met from public.study_goal(p_user, p_date) g) then
    update public.profiles set
      streak_days = case when v_p.last_study_date = p_date - 1 then streak_days + 1 else 1 end,
      last_study_date = p_date
    where id = p_user;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.meaning_parts(t text)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}')
    from regexp_split_to_table(public.normalize_expression(t), '[,、;·](?![^(]*\))') as x
$function$;

CREATE OR REPLACE FUNCTION public.normalize_expression(t text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  select lower(regexp_replace(btrim(normalize(t, NFKC)), '\s+', ' ', 'g'))
$function$;

CREATE OR REPLACE FUNCTION public.oauth_session_active(p_user_id uuid, p_client_id uuid, p_session_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from auth.sessions s
     where s.id = p_session_id and s.user_id = p_user_id and s.oauth_client_id = p_client_id)
$function$;

CREATE OR REPLACE FUNCTION public.owned_expressions(p_user_id uuid, p_lang text, p_text text, p_readings text[])
 RETURNS TABLE(expression_id uuid, rank integer)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_norm     text := public.normalize_expression(p_text);
  v_key      text := public.expression_match_key(p_lang, p_text);
  v_kana     text;
  v_readings text[];
begin
  return query
    select e.id, case when e.norm_key = v_norm then 0 else 1 end
      from public.expressions e
     where e.user_id = p_user_id and e.lang = p_lang and e.match_key = v_key and e.deleted_at is null;
  if p_lang <> 'ja' then
    return;
  end if;

  v_kana := public.to_hiragana(p_text);
  if v_kana ~ '^[ぁ-ゖー]+$' then
    return query
      -- 히라가나 ↔ 가타카나 (ごみ, ゴミ)
      select e.id, 2 from public.expressions e
       where e.user_id = p_user_id and e.kana_key = v_kana and e.match_key <> v_key and e.deleted_at is null
      union
      -- 가나로 적은 새 표현 ↔ 한자로 저장한 것의 읽기
      select e.id, 2
        from public.senses s join public.expressions e on e.id = s.expression_id
       where s.user_id = p_user_id and public.to_hiragana(s.reading) = v_kana and s.reading is not null and s.deleted_at is null
         and e.lang = 'ja' and e.kana_key is null and e.deleted_at is null;
  else
    -- 한자로 적은 새 표현의 읽기 ↔ 가나로 저장한 것
    v_readings := array(select public.to_hiragana(r) from unnest(p_readings) r);
    return query
      select e.id, 2 from public.expressions e
       where e.user_id = p_user_id and e.kana_key = any (v_readings) and e.deleted_at is null;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.owns_deck_card(p_user_id uuid, p_lang text, p_text text, p_reading text, p_meaning text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  return exists (
    select 1 from public.owned_expressions(p_user_id, p_lang, p_text, array_remove(array[p_reading], null)) o
     where o.rank < 2 or exists (
       select 1 from public.senses s
        where s.expression_id = o.expression_id and s.deleted_at is null
          and public.meaning_parts(s.meaning) && public.meaning_parts(p_meaning)));
end;
$function$;

CREATE OR REPLACE FUNCTION public.pick_extra(p_user uuid, p_limit integer, p_date date)
 RETURNS TABLE(card_id uuid, state smallint, pos bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.pick_quiz_item(p_sense_id uuid, p_state smallint, p_reps integer, p_stability double precision)
 RETURNS SETOF quiz_items
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select qi.*
    from public.quiz_items qi
   where qi.sense_id = p_sense_id and qi.status = 'ready'
   order by public.quiz_type_rank(p_state, p_reps, qi.type, public.card_is_familiar(p_state, p_stability)),
            case when qi.type = 'cloze_ai' and not public.card_is_familiar(p_state, p_stability) then null else qi.used_at end nulls first,
            qi.created_at, qi.prompt -> 'n', qi.id
   limit 1
$function$;

CREATE OR REPLACE FUNCTION public.pick_today(p_user uuid, p_limit integer, p_date date)
 RETURNS TABLE(card_id uuid, state smallint, pos bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.purged_photos()
 RETURNS SETOF text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select c.image_path from public.captures c
    join storage.objects o on o.bucket_id = 'captures' and o.name = c.image_path
   where c.user_id = (select auth.uid()) and c.purged_at is not null
   limit 100;
$function$;

CREATE OR REPLACE FUNCTION public.push_tick()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (select 1 from public.push_queue where sent_at is null and send_at <= now()) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_send_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_send_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end;
$function$;

CREATE OR REPLACE FUNCTION public.quiz_cards(p_card_ids uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
       order by (ctx.id = q.context_id) desc nulls last, ctx.saved_at desc limit 1
    ) x on true
$function$;

CREATE OR REPLACE FUNCTION public.quiz_session_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user = 'authenticated' then
    new.local_date := public.study_date((select p.timezone from public.profiles p where p.id = new.user_id), new.local_date);
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.quiz_type_rank(p_state smallint, p_reps integer, p_type text, p_familiar boolean)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.request_invite(p_email text, p_consent boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_email text := lower(btrim(p_email));
begin
  if p_consent is not true then
    raise exception 'consent_required' using errcode = '22023';
  end if;
  if v_email is null or length(v_email) > 254
     or v_email !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  -- 한 번에 하나씩 세야 동시에 불러도 상한을 넘지 않는다
  perform pg_advisory_xact_lock(hashtext('public.invite_requests'));
  if (select count(*) from public.invite_requests where created_at > now() - interval '1 day') >= 300 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;

  insert into public.invite_requests (email, consented_at)
  values (v_email, now())
  on conflict (email) do nothing;
end;
$function$;

CREATE OR REPLACE FUNCTION public.retire_old_meaning_items()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  update public.quiz_items set status = 'retired'
   where sense_id = new.id and type in ('cloze_ai', 'compose_ai') and status = 'ready';
  -- 플래시카드 앞면의 AI 예문. 요미가나는 저장한 문장이 없을 때만 그 예문의 것이다
  update public.quiz_items
     set prompt = case
           when exists (select 1 from public.contexts c where c.sense_id = new.id and c.sentence is not null)
             then prompt - 'example' - 'example_translation'
           else prompt - 'example' - 'example_translation' - 'furigana'
         end
   where sense_id = new.id and type = 'flashcard' and prompt ? 'example';
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_due(p_lang text DEFAULT NULL::text, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.revoke_capture_token(p_token text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  update public.capture_tokens set revoked_at = now()
   where user_id = (select auth.uid()) and revoked_at is null
     and token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$function$;

CREATE OR REPLACE FUNCTION public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
  delete from public.push_subscriptions s
   where s.user_id = v_uid
     and s.id not in (select x.id from public.push_subscriptions x where x.user_id = v_uid
                       order by (x.endpoint = p_endpoint) desc, x.updated_at desc, x.id desc limit 5);
end;
$function$;

CREATE OR REPLACE FUNCTION public.save_tag(p_name text, p_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid  uuid := (select auth.uid());
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_id   uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 20 then
    raise exception 'tag_name_invalid' using errcode = '22023';
  end if;
  if exists (select 1 from public.tags t
              where (t.user_id is null or t.user_id = v_uid) and lower(t.name) = lower(v_name) and t.id is distinct from p_id) then
    raise exception 'tag_exists' using errcode = '23505';
  end if;
  if p_id is not null then
    update public.tags set name = v_name where id = p_id and user_id = v_uid returning id into v_id;
    if v_id is null then
      raise exception 'tag_not_found' using errcode = 'P0002';
    end if;
    return v_id;
  end if;
  if (select count(*) from public.tags t where t.user_id = v_uid) >= 30 then
    raise exception 'tag_limit' using errcode = '54000';
  end if;
  insert into public.tags (user_id, name) values (v_uid, v_name) returning id into v_id;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.send_inquiry(p_email text, p_body text, p_consent boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_email text := lower(btrim(p_email));
  v_body  text := btrim(p_body, E' \t\r\n');
begin
  if p_consent is not true then
    raise exception 'consent_required' using errcode = '22023';
  end if;
  if v_email is null or length(v_email) > 254
     or v_email !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if coalesce(v_body, '') = '' then
    raise exception 'body_required' using errcode = '22023';
  end if;
  if length(v_body) > 1000 then
    raise exception 'body_too_long' using errcode = '22023';
  end if;

  -- 한 번에 하나씩 세야 동시에 불러도 상한을 넘지 않는다. 앱에서 온 의견은 세지 않는다
  perform pg_advisory_xact_lock(hashtext('public.feedback:web'));
  if (select count(*) from public.feedback where user_id is null and created_at > now() - interval '1 day') >= 200 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;

  insert into public.feedback (user_id, body, email, consented_at, platform)
  select null, v_body, v_email, now(), 'web'
   where not exists (select 1 from public.feedback f
                      where f.user_id is null and f.email = v_email and f.body = v_body and f.created_at > now() - interval '1 hour');
end;
$function$;

CREATE OR REPLACE FUNCTION public.senses_purge()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_captures uuid[];
begin
  update public.quiz_items
     set prompt = '{}', accepted_answers = '{}', model_answer = null, status = 'retired'
   where sense_id = new.id;
  update public.review_logs set answer_text = null, feedback = null, result = null
   where card_id in (select id from public.cards where sense_id = new.id);
  select array_agg(distinct capture_id) into v_captures
    from public.contexts where sense_id = new.id and capture_id is not null;
  update public.contexts set sentence = null, translation = null, source_app = null where sense_id = new.id;
  -- 저장한 표현이 하나도 안 남은 글은 앱 어디에서도 볼 수 없다. 검토 목록에 있는 글은 거기서 지울 수 있어 둔다
  update public.captures c set purged_at = now()
   where c.id = any (v_captures) and (c.reviewed_at is not null or c.dismissed_at is not null)
     and not public.capture_in_use(c.id);
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sentence_form(p_sense_id uuid, p_sentence text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(
    (select qi.model_answer from public.quiz_items qi
      where qi.sense_id = p_sense_id and qi.type in ('cloze_saved', 'cloze_ai') and qi.model_answer <> ''
        and replace(qi.prompt ->> 'sentence', '___', qi.model_answer) = p_sentence
      order by qi.created_at, qi.id limit 1),
    (select k.expression
       from public.contexts x
       join public.senses s on s.id = x.sense_id
       join public.expressions e on e.id = s.expression_id
       join public.candidates k on k.capture_id = x.capture_id and k.state = 'saved' and k.norm_key = e.norm_key
      where x.sense_id = p_sense_id and x.sentence = p_sentence
      order by x.saved_at desc, k.position limit 1))
$function$;

CREATE OR REPLACE FUNCTION public.set_expression_tags(p_expression_id uuid, p_tag_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
begin
  if not exists (select 1 from public.expressions e where e.id = p_expression_id and e.user_id = v_uid and e.deleted_at is null) then
    raise exception 'expression_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from unnest(p_tag_ids) as w(id)
              where not exists (select 1 from public.tags t where t.id = w.id and (t.user_id is null or t.user_id = v_uid))) then
    raise exception 'tag_not_found' using errcode = 'P0002';
  end if;
  -- '기본 덱'은 이미 붙어 있을 때만 남길 수 있다
  if exists (select 1 from public.tags t where t.key = 'deck' and t.id = any (p_tag_ids)
                and not exists (select 1 from public.expression_tags et where et.expression_id = p_expression_id and et.tag_id = t.id)) then
    raise exception 'tag_not_allowed' using errcode = '22023';
  end if;
  -- 사용자가 먼저 정했으면 AI가 나중에 붙이지 않는다
  update public.expressions set auto_tagged_at = now() where id = p_expression_id and auto_tagged_at is null;
  delete from public.expression_tags et where et.expression_id = p_expression_id and et.tag_id <> all (coalesce(p_tag_ids, '{}'));
  insert into public.expression_tags (expression_id, tag_id, user_id, source)
  select p_expression_id, w.id, v_uid, 'user' from (select distinct unnest(p_tag_ids) as id) w
  on conflict do nothing;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.skip_repeated_feedback()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (select 1 from public.feedback f
              where f.user_id = new.user_id and f.body = new.body and f.created_at > now() - interval '1 hour') then
    return null;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.study_cards(p_user uuid, p_date date, p_lang text)
 RETURNS TABLE(card_id uuid, sense_id uuid, lang text, state smallint, due timestamp with time zone, due_today boolean, postponed boolean, finished boolean, last_wrong boolean, has_item boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.study_date(p_tz text, p_date date)
 RETURNS date
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.study_goal(p_user uuid, p_date date)
 RETURNS TABLE(goal integer, done integer, fresh_done integer, open integer, remaining integer, goal_met boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.study_logs(p_user uuid, p_date date)
 RETURNS TABLE(card_id uuid, finished boolean, in_deck boolean, was_new boolean, last_wrong boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select l.card_id, bool_or(not l.again), bool_or(l.mode = 'today'), bool_or(l.was_new),
         (array_agg(l.is_correct is false or l.again order by l.created_at desc, l.id desc))[1]
    from (select rl.id, rl.card_id, rl.created_at, rl.is_correct, qs.mode,
                 rl.judged_by = 'self' and rl.rating = 1 as again,
                 rl.fsrs_log -> 'before' ->> 'state' = '0' as was_new
            from public.quiz_sessions qs
            join public.review_logs rl on rl.session_id = qs.id
           where qs.user_id = p_user and qs.local_date = p_date) l
   group by l.card_id
$function$;

CREATE OR REPLACE FUNCTION public.sync_push_plan(p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid   uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 40 then
    raise exception 'plan_too_long' using errcode = '22023';
  end if;
  -- 두 번 겹쳐 불러도 계획이 두 벌 남지 않게
  perform pg_advisory_xact_lock(hashtext('public.push_queue'), hashtext(v_uid::text));
  delete from public.push_queue where user_id = v_uid and sent_at is null;
  insert into public.push_queue (user_id, send_at, title, body, kind, copy)
  select v_uid, i.at, i.title, i.body, i.kind, i.copy
    from jsonb_to_recordset(p_items) as i(at timestamptz, title text, body text, kind text, copy text)
   where i.at between now() and now() + interval '9 days'
     and exists (select 1 from public.push_subscriptions s where s.user_id = v_uid);
  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_user_language_from_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.target_lang is null then return new; end if;
  if tg_op = 'UPDATE' and new.level is distinct from old.level then
    insert into public.user_languages (user_id, lang, level, level_auto, level_changed_at)
    values (new.id, new.target_lang, new.level, false, now())
    on conflict (user_id, lang) do update
      set level = excluded.level, level_auto = false, level_changed_at = now();
  else
    insert into public.user_languages (user_id, lang, level)
    values (new.id, new.target_lang, new.level)
    on conflict (user_id, lang) do nothing;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.to_hiragana(t text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO ''
AS $function$
  select translate(public.normalize_expression(t), 'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶ', 'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔゕゖ')
$function$;

CREATE OR REPLACE FUNCTION public.today_quiz(p_limit integer DEFAULT 20, p_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select public.quiz_cards(array(select p.card_id from public.pick_today((select auth.uid()), p_limit, p_date) p order by p.pos))
$function$;

CREATE OR REPLACE FUNCTION public.today_status(p_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
           'goal', g.goal, 'done', g.done, 'remaining', g.remaining, 'goal_met', g.goal_met, 'overdue', g.open,
           'fresh', (select count(*) from public.pick_today(p.id, 50, d.d) t where t.state = 0),
           'extra', exists (select 1 from public.pick_extra(p.id, 1, d.d)))
    from public.profiles p
   cross join lateral (select public.study_date(p.timezone, p_date) as d) d
   cross join lateral public.study_goal(p.id, d.d) g
   where p.id = (select auth.uid())
$function$;

CREATE OR REPLACE FUNCTION public.untag_deck_on_save()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  delete from public.expression_tags et using public.senses s, public.tags t
   where s.id = new.sense_id and et.expression_id = s.expression_id and t.id = et.tag_id and t.key = 'deck';
  return null;
end;
$function$;
