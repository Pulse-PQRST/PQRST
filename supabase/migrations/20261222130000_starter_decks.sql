-- 기본 덱: 저장한 표현이 없어도 바로 복습을 시작할 수 있게, 언어·레벨별 표현 30개씩
--   내용은 deck_cards 한 곳에 두고(다음 마이그레이션이 채움), 사용자가 추가하면 자기 표현·뜻·카드로 복사한다
-- 문서: docs/schema.md
create table public.deck_cards (
  lang       text not null check (lang ~ '^[a-z]{2}$'),
  level      text not null check (level in ('A1','A2','B1','B2')),
  position   smallint not null check (position >= 0),
  expression text not null,
  meaning    text not null,
  pos        text not null,
  kind       text not null check (kind in ('word','phrase','idiom')),
  reading    text,
  grammar    jsonb not null default '{}'::jsonb,
  sentences  jsonb not null,  -- 6개 [{sentence('___' 하나), answer, accepted[], translation}]. 첫 문장은 저장한 문장 자리
  compose    jsonb not null,  -- {prompt, model_answer}
  primary key (lang, level, position)
);
-- 앱은 아래 RPC로만 본다
alter table public.deck_cards enable row level security;
revoke all on public.deck_cards from public, anon, authenticated;
grant all on public.deck_cards to service_role;

alter table public.contexts drop constraint contexts_source_check;
alter table public.contexts add constraint contexts_source_check
  check (source in ('share_text','share_image','in_app_text','in_app_image','ask','llm_import','manual','deck'));
alter table public.senses drop constraint senses_created_by_check;
alter table public.senses add constraint senses_created_by_check check (created_by in ('ai','user','deck'));

-- list_decks(lang) → [{level, total, have, preview}]. have = 이미 내 목록에 있는 표현 수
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
       where d.lang = p_lang
       group by d.level
    ) x
$$;
revoke execute on function public.list_decks(text) from public, anon;
grant execute on function public.list_decks(text) to authenticated;

-- add_deck(lang, level) → 새로 넣은 표현 수. 이미 있는 표현은 건너뛴다 (두 번 눌러도 안전)
--   카드는 하루 10개씩 나온다: 1~10번은 지금, 11~20번은 내일, 21~30번은 모레
create or replace function public.add_deck(p_lang text, p_level text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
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
  if not exists (select 1 from public.deck_cards where lang = p_lang and level = p_level) then
    raise exception 'deck_not_found' using errcode = 'P0002';
  end if;

  for d in select * from public.deck_cards where lang = p_lang and level = p_level order by position loop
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
         'front', coalesce((d.grammar ->> 'article') || ' ', '') || d.expression,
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
  values (v_uid, 'deck_added', jsonb_build_object('lang', p_lang, 'level', p_level, 'added', v_n));
  return v_n;
end;
$$;
revoke execute on function public.add_deck(text, text) from public, anon;
grant execute on function public.add_deck(text, text) to authenticated;


-- 관리자 view: 기본 덱에서 넣은 것은 '저장'으로 세지 않는다. 컬럼은 그대로다
create or replace view admin.saves_daily as
with ex as (select user_id from admin.excluded_users),
s as (
  select (saved_at at time zone 'Asia/Seoul')::date as day, 'contexts' as k from public.contexts where source <> 'deck' and user_id not in (select user_id from ex)
  union all
  select (created_at at time zone 'Asia/Seoul')::date, 'resave' from public.events where name = 'resave_detected' and user_id not in (select user_id from ex)
  union all
  select (created_at at time zone 'Asia/Seoul')::date, 'sense_' || created_by from public.senses where user_id not in (select user_id from ex)
)
select day,
       count(*) filter (where k = 'contexts') as contexts_saved,
       count(*) filter (where k = 'resave') as resaves,
       count(*) filter (where k = 'sense_ai') as senses_ai,
       count(*) filter (where k = 'sense_user') as senses_user
  from s
 group by 1;

create or replace view admin.content_levels as
with lv as (select unnest(array['A1','A2','B1','B2','C1','C2']) as code, generate_series(1, 6) as n)
select e.lang, s.cefr_level,
       count(*) as senses,
       count(*) filter (where cl.n < ul_lv.n) as easier,
       count(*) filter (where cl.n = ul_lv.n) as same,
       count(*) filter (where cl.n > ul_lv.n) as harder
  from public.senses s
  join public.expressions e on e.id = s.expression_id and e.deleted_at is null
  left join public.user_languages ul on ul.user_id = s.user_id and ul.lang = e.lang
  left join lv cl on cl.code = s.cefr_level
  left join lv ul_lv on ul_lv.code = ul.level
 where s.deleted_at is null and s.created_by <> 'deck'
   and s.user_id not in (select user_id from admin.excluded_users)
 group by 1, 2;

create or replace view admin.top_expressions as
select e.lang, e.norm_key, count(distinct e.user_id) as users, count(*) as saves
  from public.expressions e
 where e.deleted_at is null
   and exists (select 1 from public.contexts c join public.senses s on s.id = c.sense_id
                where s.expression_id = e.id and c.source <> 'deck')
   and e.user_id not in (select user_id from admin.excluded_users)
 group by 1, 2;
