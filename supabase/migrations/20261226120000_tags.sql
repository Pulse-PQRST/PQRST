-- 태그: 기본 태그 7개(모두 같이 씀)와 사용자가 만든 태그를 표현에 붙인다. 시험 덱과 주제 없는 덱을 쓰지 않는다
--   새 표현은 새 문장을 만드는 호출(quiz_items_v6)이 기본 태그를 한 번 붙인다. 덱 표현은 '기본 덱'과, 덱 내용에 정해 둔 태그가 붙는다
--   지금까지 저장한 표현에는 주제를 자동으로 붙이지 않는다
-- 문서: docs/schema.md

-- -----------------------------------------------------------------------------
-- 1. 표
-- -----------------------------------------------------------------------------
-- 기본 태그는 user_id가 null이고 key가 있다. 화면 이름은 앱 i18n(tags.names)에서 key로 찾고, name은 이름이 겹치는지 볼 때 쓴다
create table public.tags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users (id) on delete cascade,
  key        text unique,
  name       text not null check (name = btrim(name) and char_length(name) between 1 and 20),
  position   smallint,
  created_at timestamptz not null default now(),
  check ((user_id is null) = (key is not null))
);
create unique index tags_user_name_uniq on public.tags (user_id, lower(name));

insert into public.tags (key, name, position) values
  ('daily', '회화', 1), ('travel', '여행', 2), ('work', '업무·학업', 3),
  ('media', '콘텐츠·미디어', 4), ('news', '뉴스·시사', 5), ('slang', '슬랭·줄임말', 6),
  -- 덱에서 온 표현에만 자동으로 붙는다. 뗄 수만 있다
  ('deck', '기본 덱', 7);

create table public.expression_tags (
  expression_id uuid not null references public.expressions (id) on delete cascade,
  tag_id        uuid not null references public.tags (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  source        text not null check (source in ('ai', 'user', 'deck')),
  created_at    timestamptz not null default now(),
  primary key (expression_id, tag_id)
);
create index expression_tags_tag_idx on public.expression_tags (tag_id);
create index expression_tags_user_idx on public.expression_tags (user_id);

-- 이미 덱에서 받은 표현에도 '기본 덱'을 붙인다. 다른 글에서 다시 저장한 것은 뺀다
insert into public.expression_tags (expression_id, tag_id, user_id, source)
select e.id, t.id, e.user_id, 'deck' from public.expressions e join public.tags t on t.key = 'deck'
 where exists (select 1 from public.senses s where s.expression_id = e.id and s.created_by = 'deck')
   and not exists (select 1 from public.senses s join public.contexts c on c.sense_id = s.id
                    where s.expression_id = e.id and c.source not in ('deck', 'manual'));

-- 덱 표현을 다른 글에서 다시 저장하면 '기본 덱'이 빠진다 (apply_confirm이 저장할 때마다 contexts를 한 줄 넣는다)
create function public.untag_deck_on_save()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.expression_tags et using public.senses s, public.tags t
   where s.id = new.sense_id and et.expression_id = s.expression_id and t.id = et.tag_id and t.key = 'deck';
  return null;
end;
$$;
revoke execute on function public.untag_deck_on_save() from public, anon, authenticated;
create trigger contexts_untag_deck after insert on public.contexts
  for each row when (new.source not in ('deck', 'manual')) execute function public.untag_deck_on_save();

-- 자동 태그는 표현마다 한 번만. 사용자가 뗀 태그가 다시 붙지 않는다
--   기본값으로 채워서 지금 있는 표현은 자동 태그 대상에서 빼고(updated_at도 그대로), 새 표현은 null로 시작한다
alter table public.expressions add column auto_tagged_at timestamptz default now();
alter table public.expressions alter column auto_tagged_at drop default;

-- -----------------------------------------------------------------------------
-- 2. 권한 — 앱은 읽기와 '내 태그 지우기'만 직접 한다. 나머지는 아래 RPC
-- -----------------------------------------------------------------------------
alter table public.tags enable row level security;
alter table public.expression_tags enable row level security;
revoke all on public.tags, public.expression_tags from anon, authenticated;
grant select, delete on public.tags to authenticated;
grant select on public.expression_tags to authenticated;
create policy "tags_select" on public.tags for select to authenticated
  using (user_id is null or user_id = (select auth.uid()));
create policy "tags_delete_own" on public.tags for delete to authenticated
  using (user_id = (select auth.uid()));
create policy "expression_tags_select_own" on public.expression_tags for select to authenticated
  using (user_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- 3. RPC
-- -----------------------------------------------------------------------------
-- save_tag(name, id) → 태그 id. id가 없으면 새로 만들고 있으면 이름을 바꾼다. 한 사람 30개까지
create function public.save_tag(p_name text, p_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
$$;
revoke execute on function public.save_tag(text, uuid) from public, anon;
grant execute on function public.save_tag(text, uuid) to authenticated;

-- set_expression_tags(expression, tags) — 표현의 태그를 이 목록으로 맞춘다. 그대로인 태그의 source는 바뀌지 않는다
create function public.set_expression_tags(p_expression_id uuid, p_tag_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
$$;
revoke execute on function public.set_expression_tags(uuid, uuid[]) from public, anon;
grant execute on function public.set_expression_tags(uuid, uuid[]) to authenticated;

-- apply_auto_tags(user, [{expression_id, keys}]) — AI가 고른 기본 태그. 아직 한 번도 안 붙인 표현에만. keys가 비면 '태그 없음'으로 끝낸다
create function public.apply_auto_tags(p_user_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
$$;
revoke execute on function public.apply_auto_tags(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_auto_tags(uuid, jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- 4. 기본 덱 — 주제 4개만 쓴다. 시험과 주제 없는 덱(general)의 행은 20261226130000에서 지운다
-- -----------------------------------------------------------------------------
-- 표현에 붙일 기본 태그의 key. 덱 주제와 상관없이 표현마다 정한다. 비어 있으면 '기본 덱'만 붙는다
alter table public.deck_cards add column tags text[] not null default '{}'
  check (tags <@ array['daily','travel','work','media','news','slang']);

-- 주제 없는 덱만 보던 옛 목록
drop function public.list_decks(text);

-- list_topic_decks(lang, level) → [{topic, total, have}]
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
      select d.topic, count(*) as total, count(e.id) as have
        from public.deck_cards d
        left join public.expressions e
          on e.user_id = (select auth.uid()) and e.lang = d.lang and e.deleted_at is null
         and e.norm_key = public.normalize_expression(d.expression)
       where d.lang = p_lang and d.level = p_level and d.topic in ('daily','travel','work','media')
       group by d.topic
    ) x
$$;

-- add_deck — 주제가 없으면 4개 주제를 모두 섞고, 태그를 붙인다. 나머지는 20261226100000과 같다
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
       and not (p_skip_owned and exists (
         select 1 from public.expressions e
          where e.user_id = v_uid and e.lang = dc.lang and e.deleted_at is null
            and e.norm_key = public.normalize_expression(dc.expression)))
     order by row_number() over (partition by dc.topic order by dc.position), array_position(c_topics, dc.topic)
     limit 30
  loop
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
revoke execute on function public.add_deck(text, text, text[], boolean) from public, anon;
grant execute on function public.add_deck(text, text, text[], boolean) to authenticated;
