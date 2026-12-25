-- 주제별 덱: 일상 회화 · 여행 · 업무·학업 · 미디어 · 시험. 지금까지의 덱은 주제 없는 'general'
--   온보딩에서 고른 주제들을 번갈아 30개 뽑는다. 내용은 다음 마이그레이션들이 채운다
-- 문서: docs/schema.md, docs/onboarding-topics.md
alter table public.deck_cards add column topic text not null default 'general'
  check (topic in ('general','daily','travel','work','media','exam'));
alter table public.deck_cards drop constraint deck_cards_pkey;
alter table public.deck_cards add primary key (lang, level, topic, position);

-- list_decks(lang) — 옛 앱이 쓰는 모양 그대로. 주제 덱은 세지 않는다
create or replace function public.list_decks(p_lang text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('level', x.level, 'total', x.total, 'have', x.have, 'preview', x.preview) order by x.level), '[]'::jsonb)
    from (
      select d.level, count(*) as total, count(e.id) as have,
             (array_agg(d.expression order by d.position))[1:4] as preview
        from public.deck_cards d
        left join public.expressions e
          on e.user_id = (select auth.uid()) and e.lang = d.lang and e.deleted_at is null
         and e.norm_key = public.normalize_expression(d.expression)
       where d.lang = p_lang and d.topic = 'general'
       group by d.level
    ) x
$$;

-- list_topic_decks(lang, level) → [{topic, total, have}]. general이 맨 앞
create function public.list_topic_decks(p_lang text, p_level text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('topic', x.topic, 'total', x.total, 'have', x.have)
                            order by array_position(array['general','daily','travel','work','media','exam'], x.topic)), '[]'::jsonb)
    from (
      select d.topic, count(*) as total, count(e.id) as have
        from public.deck_cards d
        left join public.expressions e
          on e.user_id = (select auth.uid()) and e.lang = d.lang and e.deleted_at is null
         and e.norm_key = public.normalize_expression(d.expression)
       where d.lang = p_lang and d.level = p_level
       group by d.topic
    ) x
$$;
revoke execute on function public.list_topic_decks(text, text) from public, anon;
grant execute on function public.list_topic_decks(text, text) to authenticated;

-- add_deck(lang, level, topics, skip_owned) → 새로 넣은 표현 수. topics가 없으면 general
--   skip_owned가 false(온보딩)면 정해진 30개만 본다. 다시 불러도 늘지 않는다
--   true(기본 덱 화면)면 아직 없는 표현으로만 30개까지 채운다
--   옛 앱은 인자 2개로 부른다. 함수가 둘이면 어느 쪽인지 정해지지 않아서 옛 함수를 지운다
--   카드는 하루 10개씩 나온다: 1~10번은 지금, 11~20번은 내일, 21~30번은 모레
drop function public.add_deck(text, text);
create function public.add_deck(p_lang text, p_level text, p_topics text[] default null, p_skip_owned boolean default false)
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
         'back', d.meaning, 'hint', v_first, 'reading', d.reading)), '{}', null),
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
