-- =============================================================================
-- 마이그레이션 v2 (plan.md §12-C·D·I-② · §13.3 · §12-A #23 ②)
--   1. user_languages — 학습 언어별 레벨·순서·적응형 레벨 (기기 저장 → DB)
--   2. profiles — quiz_size·hide_easy (기기 저장 → DB), notification_settings 모양 변경
--   3. llm_calls·llm_prices·app_settings — LLM 비용 기록·가격표·관리자 설정 (service_role만)
--   4. cards·review_logs 직접 쓰기 권한 회수 (FSRS는 서버만) + add_sense security definer로
--   5. admin 스키마 — 집계 view 자리 (service_role만, view는 관리자 웹 단계에서)
--   6. apply_confirm — 문맥에서 안 쓰인 뜻(in_context=false)은 문맥 문장 null (+ 기존 데이터 정리)
--   7. evaluate_level — 적응형 레벨 (service_role만, /grade 세션 완료에서 호출)
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. user_languages
-- -----------------------------------------------------------------------------
create table public.user_languages (
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lang             text not null check (lang ~ '^[a-z]{2}$'),
  level            text not null default 'A1' check (level in ('A1','A2','B1','B2','C1','C2')),
  level_auto       boolean not null default false,   -- '잘 모르겠어요' → 퀴즈 결과로 자동 조정 (§12-I ②)
  level_changed_at timestamptz,                      -- 마지막 레벨 변경(자동·수동) — 적응형 쿨다운 기준
  position         smallint not null default 0,      -- 설정에서 정한 순서 (홈·저장 목록 언어 칩 순서)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (user_id, lang)
);

create trigger user_languages_set_updated_at
  before update on public.user_languages
  for each row execute function public.set_updated_at();

alter table public.user_languages enable row level security;
create policy "user_languages_select_own" on public.user_languages for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "user_languages_insert_own" on public.user_languages for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "user_languages_update_own" on public.user_languages for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "user_languages_delete_own" on public.user_languages for delete to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.user_languages from anon;

-- 기존 사용자: 지금 언어·레벨 → 1행 (기기에만 있던 다른 언어는 앱이 첫 실행 때 올림)
insert into public.user_languages (user_id, lang, level)
select id, target_lang, level from public.profiles where target_lang is not null
on conflict do nothing;

-- 전환기 동기화: 순서 4(언어별 레벨 화면) 전까지 앱은 profiles.target_lang·level에 씀 → 그 언어 행에 맞춰 둠.
--   level을 바꾸면 지금 언어 행의 레벨도 (수동 변경 → 자동 맞추기 끔), 언어를 바꾸면 그 언어 행이 없을 때만 만듦.
--   순서 4 뒤 앱이 profiles.level을 안 쓰면 level 쪽은 더 안 불림. target_lang 쪽은 계속 무해
create or replace function public.sync_user_language_from_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
$$;
create trigger profiles_sync_user_language
  after insert or update of target_lang, level on public.profiles
  for each row execute function public.sync_user_language_from_profile();

comment on column public.profiles.level is 'v2부터 안 씀 — user_languages.level. analyze는 언어별 레벨이 없을 때만 이 값. 다음 정리 때 삭제';


-- -----------------------------------------------------------------------------
-- 2. profiles: 출제량·쉬운 단어 가리기, 알림 설정 모양
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column quiz_size smallint not null default 20
    check (quiz_size between 5 and 30 and quiz_size % 5 = 0),
  add column hide_easy boolean not null default true;

-- notification_settings
--   전: {enabled, skipped, study_time, nudge_time, quiet: ["23:00","08:00"]}
--   후: {enabled, skipped, auto_time, times: ["HH:MM", …], nudge_time, quiet: null | ["HH:MM","HH:MM"], study_time}
--   - auto_time: '최근 공부한 시간대(자동)' 줄. study_time을 직접 골랐던 행은 그 시간이 times로 가고 자동은 끔
--   - quiet: 기본 없음(§12-D #7). 예전 기본값 ["23:00","08:00"]은 사용자가 고른 게 아니라서 null로
--   - study_time: 지금 앱(순서 4 화면 전)이 읽는 키라 남겨 둠 — 순서 4에서 앱이 times로 바꾸면 다음 정리 때 삭제
alter table public.profiles alter column notification_settings set default
  '{"enabled": true, "skipped": false, "auto_time": true, "times": [], "nudge_time": "21:00", "quiet": null, "study_time": null}'::jsonb;

update public.profiles set notification_settings = jsonb_build_object(
  'enabled',    coalesce((notification_settings ->> 'enabled')::boolean, true),
  'skipped',    coalesce((notification_settings ->> 'skipped')::boolean, false),
  'auto_time',  notification_settings ->> 'study_time' is null,
  'times',      case when notification_settings ->> 'study_time' is not null
                     then jsonb_build_array(notification_settings ->> 'study_time') else '[]'::jsonb end,
  'nudge_time', coalesce(notification_settings ->> 'nudge_time', '21:00'),
  'quiet',      null,
  'study_time', notification_settings -> 'study_time'
)
where not (notification_settings ? 'times');


-- -----------------------------------------------------------------------------
-- 3. LLM 비용 기록 · 가격표 · 관리자 설정 (§13.3)
--   RLS 켜고 정책 없음 + authenticated·anon 권한 회수 → 앱은 못 읽고 못 씀, Edge Function(service_role)만
-- -----------------------------------------------------------------------------
create table public.llm_calls (
  id                 bigint generated always as identity primary key,
  created_at         timestamptz not null default now(),
  user_id            uuid references auth.users (id) on delete set null,   -- 사용자가 지워져도 비용 기록은 남김
  fn                 text not null check (fn in ('analyze','sense_match','grade','next_item','define','ask','other')),
  model              text not null,
  effort             text,
  prompt_version     text,
  capture_id         uuid,
  review_log_id      uuid,
  input_tokens       integer not null default 0 check (input_tokens >= 0),
  output_tokens      integer not null default 0 check (output_tokens >= 0),  -- 생각 토큰 포함 (응답 usage 그대로)
  cache_read_tokens  integer not null default 0 check (cache_read_tokens >= 0),
  cache_write_tokens integer not null default 0 check (cache_write_tokens >= 0),
  latency_ms         integer check (latency_ms >= 0),
  ok                 boolean not null,
  error_code         text,
  cost_usd           numeric(12,8) not null default 0 check (cost_usd >= 0)  -- 호출 시점 가격으로 계산해 저장
);
create index llm_calls_created_idx on public.llm_calls (created_at);
create index llm_calls_fn_created_idx on public.llm_calls (fn, created_at);
create index llm_calls_capture_idx on public.llm_calls (capture_id) where capture_id is not null;
create index llm_calls_user_idx on public.llm_calls (user_id) where user_id is not null;

-- USD / 100만 토큰. 프롬프트가 long_threshold 토큰을 넘으면 long_* 단가
create table public.llm_prices (
  model            text not null,
  effective_from   date not null,
  input            numeric not null,
  output           numeric not null,
  cache_read       numeric not null,
  cache_write      numeric not null,     -- 5분 캐시
  long_threshold   integer,
  long_input       numeric,
  long_output      numeric,
  long_cache_read  numeric,
  long_cache_write numeric,
  primary key (model, effective_from)
);
-- Haiku 5.5 (2026-10-07 출시 가격, 10만 토큰 이하 / 초과) — plan.md §13.3
insert into public.llm_prices values
  ('claude-haiku-5-5', '2026-10-07', 0.10, 0.50, 0.01, 0.125, 100000, 0.50, 2.50, 0.05, 0.625);

create table public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
create trigger app_settings_set_updated_at
  before update on public.app_settings
  for each row execute function public.set_updated_at();
insert into public.app_settings (key, value) values
  ('llm_daily_budget_usd', '1.0'),          -- 하루(Asia/Seoul) LLM 지출 상한 — 넘으면 LLM을 부르지 않음
  ('usd_krw', 'null'),                      -- 환율, 관리자가 입력 (관리자 웹 /costs)
  ('adaptive_level', '{
     "min_graded": 20, "window": 30, "cooldown_days": 7, "cooldown_graded": 20,
     "up_accuracy": 0.85, "up_hard_accuracy": 0.75, "up_hard_min": 10,
     "down_accuracy": 0.50, "down_soft_accuracy": 0.70, "down_easy_ratio": 0.30, "easy_window": 20,
     "min_level": "A1", "max_level": "B2"
   }');                                     -- §12-I ② 권장 수치 (관리자 웹에서 바꿀 수 있게)

do $$
declare t text;
begin
  foreach t in array array['llm_calls', 'llm_prices', 'app_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;


-- -----------------------------------------------------------------------------
-- 4. cards·review_logs 직접 쓰기 권한 회수 (FSRS는 서버만 계산) — questions [RPC] 쓰기 권한, plan §13.3
--   앱은 읽기만. 쓰기는 /confirm·/grade(service_role)와 아래 add_sense(security definer)
-- -----------------------------------------------------------------------------
revoke insert, update, delete on public.cards, public.review_logs from anon, authenticated;

-- add_sense: security invoker → definer (위 회수 뒤에도 cards에 넣을 수 있게). 소유 확인은 auth.uid()로 그대로
create or replace function public.add_sense(p_expression_id uuid, p_meaning text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_expr  public.expressions;
  v_sense uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if coalesce(btrim(p_meaning), '') = '' then
    raise exception 'empty_meaning' using errcode = '22023';
  end if;
  select * into v_expr from public.expressions
   where id = p_expression_id and user_id = v_uid and deleted_at is null;
  if v_expr.id is null then
    raise exception 'expression_not_found' using errcode = 'P0002';
  end if;

  insert into public.senses (expression_id, user_id, meaning, created_by)
  values (v_expr.id, v_uid, left(btrim(p_meaning), 200), 'user')
  returning id into v_sense;
  insert into public.cards (sense_id, user_id) values (v_sense, v_uid);
  insert into public.quiz_items (sense_id, user_id, type, prompt)
  values (v_sense, v_uid, 'flashcard',
          jsonb_build_object('front', coalesce(v_expr.base_form, v_expr.text), 'back', left(btrim(p_meaning), 200)));
  return v_sense;
end;
$$;
revoke execute on function public.add_sense(uuid, text) from public, anon;
grant execute on function public.add_sense(uuid, text) to authenticated;


-- -----------------------------------------------------------------------------
-- 5. admin 스키마 — 관리자 웹 집계 view 자리 (§13.1·13.4). service_role만
--   클라우드는 대시보드 API 설정의 Exposed schemas에 admin 추가 필요 (config.jsonc는 로컬만)
-- -----------------------------------------------------------------------------
create schema if not exists admin;
revoke all on schema admin from public, anon, authenticated;
grant usage on schema admin to service_role;
alter default privileges in schema admin revoke all on tables from public, anon, authenticated;
alter default privileges in schema admin grant select on tables to service_role;


-- -----------------------------------------------------------------------------
-- 6. apply_confirm — 문맥에서 안 쓰인 뜻은 문장 없이 (plan §12-A #23 ②)
--   payload senses[].in_context (없으면 true: 직접 입력·재저장 뜻). false면 contexts.sentence = null,
--   그 뜻의 uses_context 문제는 만들지 않음. 문맥 행 자체는 남겨서 출처·capture_id 유지 ('N번 저장함'은 캡처 단위)
-- -----------------------------------------------------------------------------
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
begin
  if not exists (select 1 from public.captures where id = v_capture and user_id = p_user_id) then
    raise exception 'capture_not_found' using errcode = 'P0002';
  end if;

  for v_item in select value from jsonb_array_elements(p_payload -> 'items') loop
    v_expr_id := null;
    v_expr_new := false;
    v_new_senses := 0;
    v_senses_out := '[]'::jsonb;

    -- 1) 표현: 매칭된 기존 뜻이 있으면 그 표현, 없으면 norm_key로 찾고, 없으면 만든다
    select s.expression_id into v_expr_id
      from jsonb_array_elements(v_item -> 'senses') x
      join public.senses s on s.id = (x.value ->> 'matched_sense_id')::uuid
      join public.expressions e on e.id = s.expression_id
     where s.user_id = p_user_id and s.deleted_at is null and e.deleted_at is null and e.lang = v_lang
     limit 1;

    if v_expr_id is null then
      select id into v_expr_id from public.expressions
       where user_id = p_user_id and lang = v_lang and deleted_at is null
         and norm_key = public.normalize_expression(coalesce(nullif(v_item ->> 'base_form', ''), v_item ->> 'expression'));
    end if;

    if v_expr_id is null then
      insert into public.expressions (user_id, lang, text, base_form)
      values (p_user_id, v_lang, v_item ->> 'expression', nullif(v_item ->> 'base_form', ''))
      returning id into v_expr_id;
      v_expr_new := true;
    else
      update public.expressions set updated_at = now() where id = v_expr_id;
    end if;

    -- 2) 뜻마다: 기존 뜻이면 문맥 +1 · Again / 새 뜻이면 뜻·문맥·카드·문제
    for v_sense in select value from jsonb_array_elements(v_item -> 'senses') loop
      v_sense_id := null;
      v_in_context := coalesce((v_sense ->> 'in_context')::boolean, true);
      v_sentence := case when v_in_context then v_item ->> 'sentence' end;
      if v_sense ->> 'matched_sense_id' is not null then
        select id into v_sense_id from public.senses
         where id = (v_sense ->> 'matched_sense_id')::uuid and user_id = p_user_id
           and expression_id = v_expr_id and deleted_at is null;
      end if;

      if v_sense_id is not null then
        insert into public.contexts (sense_id, expression_id, user_id, sentence, source, capture_id, source_app)
        values (v_sense_id, v_expr_id, p_user_id, v_sentence, v_source, v_capture, v_source_app);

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
        insert into public.senses (expression_id, user_id, meaning, pos, cefr_level, article, created_by)
        values (v_expr_id, p_user_id, v_sense ->> 'meaning', v_sense ->> 'pos', v_sense ->> 'cefr_level',
                v_sense ->> 'article', case when (v_item ->> 'manual')::boolean then 'user' else 'ai' end)
        returning id into v_sense_id;

        insert into public.contexts (sense_id, expression_id, user_id, sentence, source, capture_id, source_app)
        values (v_sense_id, v_expr_id, p_user_id, v_sentence, v_source, v_capture, v_source_app)
        returning id into v_context_id;

        insert into public.cards (sense_id, user_id) values (v_sense_id, p_user_id);

        for v_qi in select value from jsonb_array_elements(coalesce(v_sense -> 'quiz_items', '[]'::jsonb)) loop
          -- 문장이 없는 뜻은 저장 문맥 문제(uses_context)를 만들지 않음
          continue when (v_qi ->> 'uses_context')::boolean and v_sentence is null;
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

-- 기존 데이터 정리 (팀원 테스트 데이터): 검토에서 '다른 뜻'(in_context=false)으로 저장된 AI 뜻의 문맥 문장을 지우고,
-- 그 문맥을 쓰던 저장 문맥 문제는 삭제 (다음 문제는 백그라운드 생성이 채움). 플래시카드 힌트의 그 문장도 뺌
with affected as (
  select distinct ctx.id as context_id, ctx.sense_id
    from public.contexts ctx
    join public.senses s      on s.id = ctx.sense_id and s.created_by = 'ai'
    join public.expressions e on e.id = s.expression_id
    join public.candidates k  on k.capture_id = ctx.capture_id and k.user_id = ctx.user_id
                             and k.state = 'saved' and k.norm_key = e.norm_key
    cross join lateral jsonb_array_elements(k.senses) js
   where ctx.sentence is not null
     and js ->> 'meaning' = s.meaning
     and (js ->> 'in_context')::boolean is false
), del_items as (
  delete from public.quiz_items qi using affected a where qi.context_id = a.context_id
  returning qi.id
), fix_hint as (
  update public.quiz_items qi set prompt = qi.prompt - 'hint'
    from affected a where qi.sense_id = a.sense_id and qi.type = 'flashcard' and qi.prompt ? 'hint'
  returning qi.id
)
update public.contexts ctx set sentence = null from affected a where ctx.id = a.context_id;


-- -----------------------------------------------------------------------------
-- 7. evaluate_level(p_user_id, p_lang) — 적응형 레벨 (§12-I ②). service_role만 (/grade 세션 완료)
--   대상: user_languages.level_auto = true. 판단: 그 언어의 최근 채점(rule·llm) N개, 카드 난이도는 senses.cefr_level
--   수치는 app_settings.adaptive_level. 한 번에 한 단계, min_level~max_level 안에서
--   반환: {changed, reason, from?, to?, accuracy?, graded?}
-- -----------------------------------------------------------------------------
create or replace function public.evaluate_level(p_user_id uuid, p_lang text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_levels   constant text[] := array['A1','A2','B1','B2','C1','C2'];
  v_cfg      jsonb;
  v_ul       public.user_languages;
  v_cur      integer;
  v_min      integer;
  v_max      integer;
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

  v_cur := array_position(c_levels, v_ul.level);
  v_min := array_position(c_levels, coalesce(v_cfg ->> 'min_level', 'A1'));
  v_max := array_position(c_levels, coalesce(v_cfg ->> 'max_level', 'B2'));

  -- 이 언어의 채점 기록 (플래시카드 자가 평가·재저장 제외)
  create temp table if not exists pg_temp._graded (created_at timestamptz, is_correct boolean, cefr integer) on commit drop;
  truncate pg_temp._graded;
  insert into pg_temp._graded
  select rl.created_at, rl.is_correct, array_position(c_levels, s.cefr_level)
    from public.review_logs rl
    join public.cards c       on c.id = rl.card_id and c.user_id = rl.user_id
    join public.senses s      on s.id = c.sense_id
    join public.expressions e on e.id = s.expression_id
   where rl.user_id = p_user_id and e.lang = p_lang
     and rl.judged_by in ('rule', 'llm') and rl.is_correct is not null;

  select count(*) into v_total from pg_temp._graded;
  if v_total < coalesce((v_cfg ->> 'min_graded')::integer, 20) then
    return jsonb_build_object('changed', false, 'reason', 'not_enough_data', 'graded', v_total);
  end if;

  -- 쿨다운: 마지막 변경 뒤 N일 + 새 채점 N개
  if v_ul.level_changed_at is not null then
    select count(*) into v_since from pg_temp._graded where created_at > v_ul.level_changed_at;
    if now() - v_ul.level_changed_at < make_interval(days => coalesce((v_cfg ->> 'cooldown_days')::integer, 7))
       or v_since < coalesce((v_cfg ->> 'cooldown_graded')::integer, 20) then
      return jsonb_build_object('changed', false, 'reason', 'cooldown', 'graded_since', v_since);
    end if;
  end if;

  -- 최근 window개
  select count(*), avg(is_correct::int),
         count(*) filter (where cefr >= v_cur), avg(is_correct::int) filter (where cefr >= v_cur)
    into v_n, v_acc, v_hard_n, v_hard_acc
    from (select * from pg_temp._graded order by created_at desc limit coalesce((v_cfg ->> 'window')::integer, 30)) w;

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
$$;
revoke execute on function public.evaluate_level(uuid, text) from public, anon, authenticated;
grant execute on function public.evaluate_level(uuid, text) to service_role;
