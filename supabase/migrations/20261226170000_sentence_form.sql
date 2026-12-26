-- 플래시카드 예문에 나온 형태(form)도 같이 넘긴다. 앱은 기본형으로 찾아서 활용형(寝る → 寝ます, tener sed → Tengo sed)에 형광을 칠하지 못했다
--   새로 저장하는 것은 없다. 빈칸 문제의 정답과 추출한 표현이 곧 그 형태라, 이미 저장한 카드에도 바로 적용된다
-- 문서: docs/schema.md

-- sentence_form(sense, sentence) — 이 뜻의 예문에 나온 형태. 모르면 null
--   1. 이 문장으로 만든 빈칸 문제의 정답 (덱, AI 예문, 저장한 문장)
--   2. 이 문장을 저장한 캡처에서 추출한 표현 (다시 저장한 문장, 잘린 문장은 빈칸 문제가 없다)
create function public.sentence_form(p_sense_id uuid, p_sentence text)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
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
$$;
revoke execute on function public.sentence_form(uuid, text) from public, anon;
grant execute on function public.sentence_form(uuid, text) to authenticated;

-- today_quiz — form을 더한다. 나머지는 20261222120000과 같다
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


-- extra_quiz — form을 더한다. 나머지는 20261222120000과 같다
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
