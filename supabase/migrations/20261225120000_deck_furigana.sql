-- 기본 덱의 요미가나: deck_cards.sentences에 있으면 문제(prompt.furigana)로 옮긴다
--   sentences[].furigana      빈칸 문장의 조각 [{text, reading?}] (정답 자리는 '___')
--   sentences[0].furigana_full 빈칸을 채운 첫 문장의 조각. 플래시카드 예문에 쓴다
--   이미 덱을 받은 사람의 문제는 바꾸지 않는다. 앱은 요미가나가 없으면 버튼을 숨긴다
-- add_deck — 요미가나를 넘기는 두 곳만 바뀌고 나머지는 20261223100000과 같다
create or replace function public.add_deck(p_lang text, p_level text, p_topics text[] default null, p_skip_owned boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_topics constant text[] := array['daily','travel','work','media','exam'];
  v_uid   uuid := (select auth.uid());
  v_topics text[];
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
  if exists (select 1 from unnest(case when v_topics = '{}' then array['general'] else v_topics end) as w(x)
              where (v_topics <> '{}' and array_position(c_topics, w.x) is null)
                 or not exists (select 1 from public.deck_cards dc where dc.lang = p_lang and dc.level = p_level and dc.topic = w.x)) then
    raise exception 'deck_not_found' using errcode = 'P0002';
  end if;

  -- 주제를 번갈아 앞에서부터 30개. 주제마다 가진 수가 달라도 번갈아 나오게 남은 것끼리 순서를 매긴다
  for d in
    select * from public.deck_cards dc
     where dc.lang = p_lang and dc.level = p_level
       and dc.topic = any (case when v_topics = '{}' then array['general'] else v_topics end)
       and not (p_skip_owned and exists (
         select 1 from public.expressions e
          where e.user_id = v_uid and e.lang = dc.lang and e.deleted_at is null
            and e.norm_key = public.normalize_expression(dc.expression)))
     order by row_number() over (partition by dc.topic order by dc.position), array_position(c_topics, dc.topic)
     limit 30
  loop
    insert into public.expressions (user_id, lang, text, kind)
    values (v_uid, d.lang, d.expression, d.kind)
    on conflict (user_id, lang, norm_key) where deleted_at is null do nothing
    returning id into v_expr;
    continue when v_expr is null;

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
revoke execute on function public.add_deck(text, text, text[], boolean) from public, anon;
grant execute on function public.add_deck(text, text, text[], boolean) to authenticated;
