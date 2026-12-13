-- =============================================================================
-- 마이그레이션 v3 (plan.md §14 — 12/13 5차 결정)
--   1. FK 단순화: 하위 테이블 FK를 한 칸으로, FK 대상용 unique (id, user_id)·(id, expression_id, user_id) 삭제,
--      contexts.expression_id 삭제 (뜻을 거쳐 찾음)
--   2. 언어별 정보: senses.article → grammar jsonb, reading·tip / contexts.translation·is_truncated /
--      expressions·candidates.kind / candidates의 article·cefr_level → senses jsonb 안으로
--   3. normalize_expression NFC → NFKC (전각·반각을 같게) + norm_key 다시 계산
--   4. 쓰기 규칙: 읽기는 RLS, 쓰기는 service_role·security definer RPC. 앱은 칸 단위 grant만
--   5. RPC: apply_confirm(새 칸·잘린 문장) · add_sense(예문 인자) · today_quiz(grammar·reading·번역) ·
--      complete_quiz_session(definer)
-- 클라우드는 적용 전에 학습 데이터를 비운다(§14.5, 마이그레이션 파일에는 넣지 않음). 로컬 데이터는 옮겨진다.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. FK 단순화 (§14.4)
-- -----------------------------------------------------------------------------
-- 1-1. 여러 칸짜리 FK 전부 삭제 (이름은 Postgres가 붙인 것이라 카탈로그에서 찾는다)
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
      from pg_constraint c
     where c.contype = 'f'
       and c.connamespace = 'public'::regnamespace
       and array_length(c.conkey, 1) > 1
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

-- 1-2. contexts.expression_id 삭제 (뜻을 거쳐 찾음 — 같은 정보가 두 군데 있으면 어긋날 수만 있음)
drop index if exists public.contexts_expression_idx;
alter table public.contexts drop column expression_id;

-- 1-3. FK 대상용 unique 삭제: (id, user_id), (id, expression_id, user_id)
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
      from pg_constraint c
     where c.contype = 'u'
       and c.connamespace = 'public'::regnamespace
       and array_length(c.conkey, 1) > 1
       and (select array_agg(a.attname::text order by a.attname)
              from pg_attribute a
             where a.attrelid = c.conrelid and a.attnum = any (c.conkey))
           in (array['id','user_id'], array['expression_id','id','user_id'])
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

-- 1-4. 한 칸 FK (cascade·set null 동작은 v1 그대로)
alter table public.candidates
  add constraint candidates_capture_id_fkey foreign key (capture_id) references public.captures (id) on delete cascade;
alter table public.senses
  add constraint senses_expression_id_fkey foreign key (expression_id) references public.expressions (id) on delete cascade;
alter table public.contexts
  add constraint contexts_sense_id_fkey foreign key (sense_id) references public.senses (id) on delete cascade,
  add constraint contexts_capture_id_fkey foreign key (capture_id) references public.captures (id) on delete set null;
alter table public.cards
  add constraint cards_sense_id_fkey foreign key (sense_id) references public.senses (id) on delete cascade;
alter table public.quiz_items
  add constraint quiz_items_sense_id_fkey foreign key (sense_id) references public.senses (id) on delete cascade,
  add constraint quiz_items_context_id_fkey foreign key (context_id) references public.contexts (id) on delete set null;
alter table public.review_logs
  add constraint review_logs_card_id_fkey foreign key (card_id) references public.cards (id) on delete cascade,
  add constraint review_logs_quiz_item_id_fkey foreign key (quiz_item_id) references public.quiz_items (id) on delete set null,
  add constraint review_logs_session_id_fkey foreign key (session_id) references public.quiz_sessions (id) on delete set null;

-- FK 쪽 인덱스 (cascade·set null이 순차 탐색하지 않게)
create index if not exists cards_sense_idx on public.cards (sense_id);
create index if not exists quiz_items_context_idx on public.quiz_items (context_id) where context_id is not null;
create index if not exists review_logs_quiz_item_idx on public.review_logs (quiz_item_id) where quiz_item_id is not null;


-- -----------------------------------------------------------------------------
-- 2. 언어별 정보 (§14.1·14.2)
-- -----------------------------------------------------------------------------
-- senses: article → grammar jsonb (언어별 키: gender·article·plural / ja verb_class / zh measure_word — schema.md §8)
alter table public.senses
  add column grammar jsonb not null default '{}'::jsonb check (jsonb_typeof(grammar) = 'object'),
  add column reading text,   -- ja 히라가나 · zh 성조 병음. 뜻마다 다를 수 있음 (行 xíng / háng)
  add column tip     text;   -- 짧은 학습 팁, 필요 없으면 null
update public.senses set grammar = jsonb_build_object('article', article) where article is not null;
alter table public.senses drop column article;

-- contexts: 문장 번역 (검토 화면·퀴즈 힌트), 잘린 문장 (스크린샷 — 저장 문맥 문제를 만들지 않음)
alter table public.contexts
  add column translation  text,
  add column is_truncated boolean not null default false;

-- kind: word · phrase · idiom (퀴즈 유형 고를 때 참고)
alter table public.expressions add column kind text check (kind in ('word','phrase','idiom'));
alter table public.candidates  add column kind text check (kind in ('word','phrase','idiom'));

-- candidates: 문맥 번역·잘림, article·cefr_level은 senses jsonb 안으로 (뜻마다 다름)
--   senses jsonb: [{meaning, reading, cefr, grammar, tip, in_context, matched_sense_id}]
alter table public.candidates
  add column context_translation text,
  add column context_truncated   boolean not null default false;
update public.candidates k set senses = (
  select coalesce(jsonb_agg(
           x.value
           || jsonb_build_object('cefr', coalesce(x.value -> 'cefr', to_jsonb(k.cefr_level)))
           || jsonb_build_object('grammar', coalesce(x.value -> 'grammar',
                case when k.article is not null then jsonb_build_object('article', k.article) else '{}'::jsonb end))
           order by x.ordinality), '[]'::jsonb)
    from jsonb_array_elements(k.senses) with ordinality x
)
where k.cefr_level is not null or k.article is not null;
alter table public.candidates drop column article, drop column cefr_level;


-- -----------------------------------------------------------------------------
-- 3. normalize_expression NFKC (§14.3) — 전각·반각(Ｗ/W, ｶ/カ)을 같게. 악센트는 NFKC에서도 남음 (D3)
--   generated 칸은 함수만 바꾸면 저장된 값이 안 바뀌어서 칸을 다시 만든다 (PG16에 SET EXPRESSION 없음)
-- -----------------------------------------------------------------------------
create or replace function public.normalize_expression(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(regexp_replace(btrim(normalize(t, NFKC)), '\s+', ' ', 'g'))
$$;

drop index if exists public.expressions_user_lang_norm_key_uniq;
alter table public.expressions drop column norm_key;
alter table public.expressions
  add column norm_key text generated always as (public.normalize_expression(coalesce(base_form, text))) stored;
create unique index expressions_user_lang_norm_key_uniq
  on public.expressions (user_id, lang, norm_key)
  where deleted_at is null;

alter table public.candidates drop column norm_key;
alter table public.candidates
  add column norm_key text generated always as (public.normalize_expression(coalesce(base_form, expression))) stored;


-- -----------------------------------------------------------------------------
-- 4. 쓰기 규칙 (§14.4): 읽기는 RLS, 쓰기는 service_role(Edge Function)·security definer RPC
--   앱이 직접 쓰는 곳(12/13 코드 확인)만 칸 단위 grant:
--     expressions(deleted_at) · senses(meaning) · captures(reviewed_at, dismissed_at) — update
--     profiles(update) · events(insert) · quiz_sessions(insert) · user_languages(전부) · capture_tokens(RPC) — 그대로
-- -----------------------------------------------------------------------------
revoke insert, update, delete on
  public.captures, public.candidates, public.expressions, public.senses, public.contexts,
  public.quiz_items, public.quiz_sessions
  from anon, authenticated;
grant insert on public.quiz_sessions to authenticated;
grant update (deleted_at) on public.expressions to authenticated;
grant update (meaning) on public.senses to authenticated;
grant update (reviewed_at, dismissed_at) on public.captures to authenticated;


-- -----------------------------------------------------------------------------
-- 5. RPC
-- -----------------------------------------------------------------------------

-- 5-1. apply_confirm — payload (supabase/functions/_shared/confirm.ts ConfirmPayload)
--   item: + kind, translation, is_truncated / sense: grammar·reading·tip (article 대신), cefr_level
--   is_truncated면 문장은 저장하되 저장 문맥 문제(uses_context)는 만들지 않음 (§14.1)
--   AI 문제(c·e)는 payload에 없어도 됨 — 저장 뒤 백그라운드 생성 (#28)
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

    -- 1) 표현: 매칭된 기존 뜻이 있으면 그 표현, 없으면 norm_key로 찾고, 없으면 만든다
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
revoke execute on function public.apply_confirm(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_confirm(uuid, jsonb) to service_role;


-- 5-2. add_sense(expression, meaning, example) — 9-4 뜻 직접 추가. 예문이 있으면 문맥 1행 (앱이 contexts에 직접 쓰던 것을 옮김)
--   2인자 버전을 지우고 새로 만든다 (PostgREST가 기본값 있는 겹친 함수를 헷갈리지 않게)
drop function if exists public.add_sense(uuid, text);
create or replace function public.add_sense(p_expression_id uuid, p_meaning text, p_example text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
$$;
revoke execute on function public.add_sense(uuid, text, text) from public, anon;
grant execute on function public.add_sense(uuid, text, text) to authenticated;


-- 5-3. today_quiz — article 대신 grammar·reading·tip, 문맥 번역. 'article'은 grammar.article로 남겨 둠(옛 앱 호환)
create or replace function public.today_quiz(p_limit integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with due as (
    select c.id as card_id, c.sense_id, c.state, c.reps, c.due,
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
           'card_state', d.state) order by d.due), '[]'::jsonb)
    from due d
    cross join lateral (
      select qi.* from public.quiz_items qi
       where qi.sense_id = d.sense_id and qi.status = 'ready'
       order by public.quiz_type_rank(d.state, d.reps, qi.type), qi.used_at nulls first, qi.created_at
       limit 1
    ) q
    left join lateral (
      select ctx.sentence, ctx.translation from public.contexts ctx
       where ctx.sense_id = d.sense_id and ctx.sentence is not null
       order by ctx.saved_at desc limit 1
    ) x on true
$$;
revoke execute on function public.today_quiz(integer) from public, anon;
grant execute on function public.today_quiz(integer) to authenticated;


-- 5-4. complete_quiz_session — security definer (quiz_sessions update 권한을 회수해서). 소유 확인은 auth.uid()
--   + 적응형 레벨(§12-I ②): 세션이 끝나면 지금 언어로 evaluate_level 한 번 → 결과를 'level'로 같이 돌려줌
--     (앱은 세션 완료를 이 RPC로 하므로 /grade 대신 여기서 부른다. 같은 날 두 번째 세션도 평가 — 쿨다운이 막음)
create or replace function public.complete_quiz_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_s      public.quiz_sessions;
  v_streak integer;
  v_first  boolean;
  v_lang   text;
  v_level  jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  update public.quiz_sessions set completed_at = coalesce(completed_at, now())
   where id = p_session_id and user_id = v_uid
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
  where p.id = v_uid
  returning streak_days, target_lang into v_streak, v_lang;

  v_first := not exists (
    select 1 from public.quiz_sessions
     where user_id = v_s.user_id and local_date = v_s.local_date and completed_at is not null and id <> v_s.id);

  insert into public.events (user_id, name, props)
  values (v_s.user_id, 'quiz_completed', jsonb_build_object(
    'session_id', v_s.id, 'local_date', v_s.local_date, 'seen', v_s.seen_count,
    'composed', v_s.composed_count, 'correct', v_s.correct_count, 'first_today', v_first));

  if v_lang is not null then
    v_level := public.evaluate_level(v_uid, v_lang);
  end if;

  return jsonb_build_object('seen_count', v_s.seen_count, 'composed_count', v_s.composed_count,
                            'correct_count', v_s.correct_count, 'streak_days', v_streak,
                            'level', coalesce(v_level, jsonb_build_object('changed', false)));
end;
$$;
revoke execute on function public.complete_quiz_session(uuid) from public, anon;
grant execute on function public.complete_quiz_session(uuid) to authenticated;


-- -----------------------------------------------------------------------------
-- 6. LLM 비용 (§13.3·13.6 순서 2) — _shared/llm.ts가 호출마다 토큰만 넣으면 DB가 가격표로 cost_usd를 채움
-- -----------------------------------------------------------------------------
-- 호출 시점 가격: 그 모델의 effective_from ≤ 호출일 중 가장 최근 행. 프롬프트(입력+캐시) 토큰이 long_threshold를 넘으면 long_* 단가
create or replace function public.llm_calls_set_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p      public.llm_prices;
  v_long boolean;
begin
  if new.cost_usd is not null and new.cost_usd > 0 then return new; end if;
  select * into p from public.llm_prices
   where model = new.model and effective_from <= (new.created_at at time zone 'UTC')::date
   order by effective_from desc limit 1;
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
$$;
create trigger llm_calls_set_cost
  before insert on public.llm_calls
  for each row execute function public.llm_calls_set_cost();
revoke execute on function public.llm_calls_set_cost() from public, anon, authenticated;

-- 오늘(Asia/Seoul) 지출 vs 하루 상한 — 함수가 LLM을 부르기 전에 확인 (넘으면 llm_budget_exceeded)
create or replace function public.llm_budget_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'spent_usd', coalesce((select sum(cost_usd) from public.llm_calls
                            where created_at >= (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')), 0),
    'budget_usd', (select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end
                     from public.app_settings where key = 'llm_daily_budget_usd'))
$$;
revoke execute on function public.llm_budget_status() from public, anon, authenticated;
grant execute on function public.llm_budget_status() to service_role;
