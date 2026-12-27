-- 같은 표현을 다시 저장하면 작문 문제에서 번역이 사라지던 것.
-- 저장한 문장으로 만든 문제(cloze_saved, compose_saved)는 처음 저장한 문장으로 만들어져 있는데,
-- 가장 최근 문장과 그 번역을 보내서 앱이 다른 문장의 번역으로 보고 숨겼다.
-- 문제를 만든 문장(quiz_items.context_id)을 먼저 고르고, 없으면(플래시카드, AI 문제, 지운 문장) 전처럼 가장 최근 문장을 보낸다
create or replace function public.quiz_cards(p_card_ids uuid[])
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
       order by (ctx.id = q.context_id) desc nulls last, ctx.saved_at desc limit 1
    ) x on true
$$;
