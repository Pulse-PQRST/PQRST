-- 표기만 다른 표현을 한 표현으로 본다. 화면에 보이는 표기와 norm_key(유일)는 그대로 두고, 찾을 때만 match_key를 더 본다
--   하이픈(low-key = lowkey), 스페인어·프랑스어 정관사(la casa = casa), 영어 one's 자리(make up your mind = make up one's mind)
--   일본어 가나·한자(たべる = 食べる)는 읽기와 뜻이 모두 같을 때만. 읽기만 같은 橋와 箸는 합치지 않는다
--   이미 둘로 저장된 표현은 합치지 않는다

-- 1. 비교용 표기. 규칙을 바꾸면 expressions.match_key 칸을 다시 만들어야 한다
create function public.expression_match_key(p_lang text, p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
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
$$;

-- 2. 가타카나 → 히라가나 (TS kataToHira와 같은 규칙)
create function public.to_hiragana(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select translate(public.normalize_expression(t), 'ァアィイゥウェエォオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂッツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモャヤュユョヨラリルレロヮワヰヱヲンヴヵヶ', 'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをんゔゕゖ')
$$;

-- 3. 찾을 때 쓰는 칸과 인덱스. kana_key는 일본어를 가나로만 적은 표현의 히라가나, 아니면 null
alter table public.expressions
  add column match_key text generated always as (public.expression_match_key(lang, coalesce(base_form, text))) stored,
  add column kana_key text generated always as (
    case when lang = 'ja' and public.to_hiragana(coalesce(base_form, text)) ~ '^[ぁ-ゖー]+$'
         then public.to_hiragana(coalesce(base_form, text)) end) stored;
create index expressions_user_lang_match_key_idx on public.expressions (user_id, lang, match_key) where deleted_at is null;
create index expressions_user_kana_key_idx on public.expressions (user_id, kana_key) where deleted_at is null and kana_key is not null;
create index senses_user_reading_idx on public.senses (user_id, public.to_hiragana(reading)) where deleted_at is null and reading is not null;

-- 4. 이 표현과 같은 내 표현. rank 0 같은 표기, 1 표기만 다름, 2 일본어 가나·한자(뜻까지 같은지는 부르는 쪽이 본다)
--   plpgsql: 덱 목록은 카드마다 한 번씩 부르므로 실행 계획을 다시 쓰게
create function public.owned_expressions(p_user_id uuid, p_lang text, p_text text, p_readings text[])
returns table (expression_id uuid, rank integer)
language plpgsql
stable
set search_path = ''
as $$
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
$$;

-- 5. 저장 직전 확인용. p_items: [{text, readings}] → 같은 순서로 [{key, owned: [{id, senses: [{id, meaning}]}]}]
create function public.find_owned_senses(p_user_id uuid, p_lang text, p_items jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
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
$$;

-- 6. 덱 카드를 이미 가졌는지. 가나·한자만 다르면 뜻도 같아야 한다
create function public.owns_deck_card(p_user_id uuid, p_lang text, p_text text, p_reading text, p_meaning text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  return exists (
    select 1 from public.owned_expressions(p_user_id, p_lang, p_text, array_remove(array[p_reading], null)) o
     where o.rank < 2 or exists (
       select 1 from public.senses s
        where s.expression_id = o.expression_id and s.deleted_at is null
          and public.meaning_parts(s.meaning) && public.meaning_parts(p_meaning)));
end;
$$;

revoke execute on function public.expression_match_key(text, text) from public, anon;
revoke execute on function public.to_hiragana(text) from public, anon;
revoke execute on function public.owned_expressions(uuid, text, text, text[]) from public, anon, authenticated;
revoke execute on function public.find_owned_senses(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.owns_deck_card(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.expression_match_key(text, text) to authenticated, service_role;
grant execute on function public.to_hiragana(text) to authenticated, service_role;
grant execute on function public.owned_expressions(uuid, text, text, text[]) to service_role;
grant execute on function public.find_owned_senses(uuid, text, jsonb) to service_role;
grant execute on function public.owns_deck_card(uuid, text, text, text, text) to service_role;

-- 7. apply_confirm — 새 뜻도 표기만 다른 내 표현 밑에 넣는다. 나머지는 20261213180000과 같다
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
$$;

-- 8. list_topic_decks, add_deck — 가진 표현을 셀 때와 건너뛸 때 같은 기준. 나머지는 20261226120000과 같다
create or replace function public.list_topic_decks(p_lang text, p_level text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('topic', x.topic, 'total', x.total, 'have', x.have)
                            order by array_position(array['daily','travel','work','media'], x.topic)), '[]'::jsonb)
    from (
      select d.topic, count(*) as total, count(*) filter (where public.owns_deck_card(
               (select auth.uid()), d.lang, d.expression, d.reading, d.meaning)) as have
        from public.deck_cards d
       where d.lang = p_lang and d.level = p_level and d.topic in ('daily','travel','work','media')
       group by d.topic
    ) x
$$;

create or replace function public.add_deck(p_lang text, p_level text, p_topics text[] default null, p_skip_owned boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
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
$$;
