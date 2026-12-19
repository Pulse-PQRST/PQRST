-- MCP(get_today_review)용 복습 조회 — today_quiz와 달리 언어를 고를 수 있고, 문제(quiz_items)가 없어도 카드를 준다
--   Claude가 대화로 복습시키는 용도라 채점·FSRS 기록은 하지 않는다 (읽기만, 카드·문제를 바꾸지 않음)
--   review_due(p_lang, p_limit) → { lang, due_total, due_by_lang: {en: 3, ja: 1}, items: [...] }
--     p_lang이 null이면 profiles.target_lang. items는 due 순서로 최대 p_limit개(1~50)
create or replace function public.review_due(p_lang text default null, p_limit integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select coalesce(p_lang, (select target_lang from public.profiles where id = (select auth.uid()))) as lang
  ),
  due_all as (
    select c.id as card_id, c.sense_id, c.state, c.due, e.lang,
           s.meaning, s.grammar, s.reading, s.tip, e.text as expression, e.base_form, e.kind
      from public.cards c
      join public.senses s on s.id = c.sense_id and s.deleted_at is null
      join public.expressions e on e.id = s.expression_id and e.deleted_at is null
     where c.user_id = (select auth.uid())
       and c.due <= now()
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
$$;
revoke execute on function public.review_due(text, integer) from public, anon;
grant execute on function public.review_due(text, integer) to authenticated;
