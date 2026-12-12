-- =============================================================================
-- PQRST schema v1
-- 정본: docs/schema.md (권장안 v1, 12/13 팀 확인). 이 파일을 바꾸면 문서도 같은 PR에서 고친다.
--
-- 원칙
--   * 분류값은 enum 대신 text + CHECK (D7)
--   * 모든 테이블에 user_id → RLS는 `user_id = auth.uid()` 한 줄 (schema.md §5)
--   * 하위 테이블은 (부모 id, user_id) 복합 FK → 다른 사용자의 행을 참조할 수 없음
--   * 삭제는 soft delete(deleted_at) — expressions, senses
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. 공용 함수
-- -----------------------------------------------------------------------------

-- D3: norm_key = NFC 정규화 + 소문자 + 공백 정리. 악센트는 지우지 않는다 (papa ≠ papá).
-- Edge Function에서 n-gram 조회할 때도 같은 규칙을 써야 한다 (TS 쪽: NFC → toLowerCase → trim → 공백 1칸).
create or replace function public.normalize_expression(t text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(regexp_replace(btrim(normalize(t, NFC)), '\s+', ' ', 'g'))
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;


-- -----------------------------------------------------------------------------
-- 1. profiles
-- -----------------------------------------------------------------------------
create table public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  native_lang           text not null default 'ko',
  target_lang           text,                                   -- 온보딩 전엔 null
  level                 text not null default 'A1'
                          check (level in ('A1','A2','B1','B2','C1','C2')),
  auto_save             boolean not null default false,
  notification_settings jsonb not null default
    '{"enabled": true, "skipped": false, "study_time": null, "nudge_time": "21:00", "quiet": ["23:00", "08:00"]}'::jsonb,
  timezone              text not null default 'Asia/Seoul',
  streak_days           integer not null default 0 check (streak_days >= 0),
  last_study_date       date,
  freeze_available      integer not null default 0 check (freeze_available >= 0),
  onboarded_at          timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 가입(익명 포함) 시 profiles 행 자동 생성
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- -----------------------------------------------------------------------------
-- 2. capture_tokens — 공유 확장 전용 인증 (원문은 기기에만, DB엔 SHA-256 hex만)
-- -----------------------------------------------------------------------------
create table public.capture_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  token_hash   text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  label        text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);

create index capture_tokens_user_idx on public.capture_tokens (user_id);

-- 앱이 호출 → 원문 토큰을 한 번만 돌려준다 (App Group 키체인에 저장).
-- /capture Edge Function은 헤더 토큰을 같은 방식(sha256 → hex)으로 해시해 revoked_at is null 행을 찾는다.
create or replace function public.create_capture_token(p_label text default null)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_token text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  -- gen_random_uuid()는 CSPRNG 기반 122bit → 두 개 이어서 244bit
  v_token := 'pqc_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.capture_tokens (user_id, token_hash, label)
  values (auth.uid(), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), p_label);
  return v_token;
end;
$$;


-- -----------------------------------------------------------------------------
-- 3. captures — 입력 1건
-- -----------------------------------------------------------------------------
create table public.captures (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lang           text not null,
  source         text not null
                   check (source in ('share_text','share_image','in_app_text','in_app_image','ask','llm_import')),
  raw_text       text,
  image_path     text,                                          -- Storage captures/{user_id}/{id}.jpg
  source_app     text,
  status         text not null default 'analyzing'
                   check (status in ('analyzing','done','failed','duplicate')),
  error          text,
  model          text,                                          -- D8 (MVP 기간 한정)
  prompt_version text,
  llm_output     jsonb,
  created_at     timestamptz not null default now(),
  analyzed_at    timestamptz,
  reviewed_at    timestamptz,
  dismissed_at   timestamptz,
  unique (id, user_id),
  constraint captures_text_len check (
    source not in ('share_text','in_app_text') or char_length(raw_text) <= 300
  )
);

create index captures_user_created_idx on public.captures (user_id, created_at desc);


-- -----------------------------------------------------------------------------
-- 4. candidates — AI가 제안한 표현 (검토 탭)
-- -----------------------------------------------------------------------------
create table public.candidates (
  id               uuid primary key default gen_random_uuid(),
  capture_id       uuid not null,
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  position         integer not null default 0,
  expression       text not null,
  base_form        text,
  norm_key         text generated always as (public.normalize_expression(coalesce(base_form, expression))) stored,
  pos              text,
  cefr_level       text check (cefr_level in ('A1','A2','B1','B2','C1','C2')),
  article          text,                                        -- 성이 있는 언어의 명사만
  recommended      boolean not null default false,
  is_easy          boolean not null default false,
  senses           jsonb not null default '[]'::jsonb
                     check (jsonb_typeof(senses) = 'array'),    -- [{meaning, in_context, matched_sense_id}]
  context_sentence text,
  quiz_seed        jsonb,
  origin           text not null default 'ai' check (origin in ('ai','manual')),
  state            text not null default 'pending' check (state in ('pending','saved','discarded')),
  edited           boolean not null default false,              -- H2
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (capture_id, user_id) references public.captures (id, user_id) on delete cascade
);

create index candidates_capture_idx on public.candidates (capture_id, position);
create index candidates_user_state_idx on public.candidates (user_id, state);

create trigger candidates_set_updated_at
  before update on public.candidates
  for each row execute function public.set_updated_at();


-- -----------------------------------------------------------------------------
-- 5. expressions → senses → contexts (D1)
-- -----------------------------------------------------------------------------
create table public.expressions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lang       text not null,
  text       text not null,
  base_form  text,
  norm_key   text generated always as (public.normalize_expression(coalesce(base_form, text))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);

-- D3: (user_id, lang, norm_key) 유일 — 삭제된 표현은 제외
create unique index expressions_user_lang_norm_key_uniq
  on public.expressions (user_id, lang, norm_key)
  where deleted_at is null;

create trigger expressions_set_updated_at
  before update on public.expressions
  for each row execute function public.set_updated_at();


create table public.senses (
  id            uuid primary key default gen_random_uuid(),
  expression_id uuid not null,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meaning       text not null,
  pos           text,
  cefr_level    text check (cefr_level in ('A1','A2','B1','B2','C1','C2')),
  article       text,
  created_by    text not null default 'ai' check (created_by in ('ai','user')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  unique (id, user_id),
  unique (id, expression_id, user_id),
  foreign key (expression_id, user_id) references public.expressions (id, user_id) on delete cascade
);

create index senses_expression_idx on public.senses (expression_id) where deleted_at is null;

create trigger senses_set_updated_at
  before update on public.senses
  for each row execute function public.set_updated_at();


-- 저장할 때마다 1행. "N번 저장함" = count(*) where expression_id = ? (D4)
create table public.contexts (
  id            uuid primary key default gen_random_uuid(),
  sense_id      uuid not null,
  expression_id uuid not null,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  sentence      text,
  source        text not null
                  check (source in ('share_text','share_image','in_app_text','in_app_image','ask','llm_import','manual')),
  capture_id    uuid,
  source_app    text,
  saved_at      timestamptz not null default now(),
  unique (id, user_id),
  -- sense와 expression이 서로 맞는지 + 같은 사용자인지 한 번에 보장
  foreign key (sense_id, expression_id, user_id)
    references public.senses (id, expression_id, user_id) on delete cascade,
  foreign key (capture_id, user_id)
    references public.captures (id, user_id) on delete set null (capture_id)
);

create index contexts_expression_idx on public.contexts (expression_id);
create index contexts_sense_idx on public.contexts (sense_id);
create index contexts_capture_idx on public.contexts (capture_id) where capture_id is not null;


-- -----------------------------------------------------------------------------
-- 6. cards — 뜻마다 1장, ts-fsrs Card 상태 (D2)
-- -----------------------------------------------------------------------------
create table public.cards (
  id             uuid primary key default gen_random_uuid(),
  sense_id       uuid not null unique,
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  due            timestamptz not null default now(),
  stability      double precision not null default 0,
  difficulty     double precision not null default 0,
  elapsed_days   integer not null default 0,
  scheduled_days integer not null default 0,
  learning_steps integer not null default 0,
  reps           integer not null default 0,
  lapses         integer not null default 0,
  -- ts-fsrs State 숫자값 그대로: 0 New · 1 Learning · 2 Review · 3 Relearning
  state          smallint not null default 0 check (state between 0 and 3),
  last_review    timestamptz,
  created_at     timestamptz not null default now(),
  unique (id, user_id),
  foreign key (sense_id, user_id) references public.senses (id, user_id) on delete cascade
);

-- 오늘의 퀴즈 조회
create index cards_user_due_idx on public.cards (user_id, due);


-- -----------------------------------------------------------------------------
-- 7. quiz_items — 화면에 보이는 모든 문제 (D10)
-- -----------------------------------------------------------------------------
create table public.quiz_items (
  id               uuid primary key default gen_random_uuid(),
  sense_id         uuid not null,
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type             text not null
                     check (type in ('flashcard','cloze_saved','cloze_ai','compose_saved','compose_ai')),
  context_id       uuid,                                        -- b·d (저장 문맥 기반)
  prompt           jsonb not null default '{}'::jsonb,          -- 문장, 빈칸 위치, 힌트
  accepted_answers text[] not null default '{}',
  model_answer     text,
  status           text not null default 'ready' check (status in ('ready','used','retired')),
  created_at       timestamptz not null default now(),
  used_at          timestamptz,
  unique (id, user_id),
  foreign key (sense_id, user_id) references public.senses (id, user_id) on delete cascade,
  foreign key (context_id, user_id)
    references public.contexts (id, user_id) on delete set null (context_id)
);

create index quiz_items_sense_status_idx on public.quiz_items (sense_id, status);
create index quiz_items_user_status_idx on public.quiz_items (user_id, status);


-- -----------------------------------------------------------------------------
-- 8. quiz_sessions
-- -----------------------------------------------------------------------------
create table public.quiz_sessions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  local_date     date not null,
  started_at     timestamptz not null default now(),
  completed_at   timestamptz,
  seen_count     integer not null default 0 check (seen_count >= 0),
  composed_count integer not null default 0 check (composed_count >= 0),
  correct_count  integer not null default 0 check (correct_count >= 0),
  unique (id, user_id)
);

create index quiz_sessions_user_date_idx on public.quiz_sessions (user_id, local_date desc);


-- -----------------------------------------------------------------------------
-- 9. review_logs — 문제 하나 풀 때마다 1행 (재저장 Again 포함)
-- -----------------------------------------------------------------------------
create table public.review_logs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id      uuid not null,
  quiz_item_id uuid,                                            -- resave면 null
  session_id   uuid,
  rating       smallint not null check (rating between 1 and 4), -- FSRS Again=1 … Easy=4
  is_correct   boolean,                                         -- 플래시카드는 null
  judged_by    text not null check (judged_by in ('rule','llm','self','resave')),
  judge_status text not null default 'done' check (judge_status in ('pending','done')),
  answer_text  text check (char_length(answer_text) <= 500),    -- D9 (MVP 기간 한정)
  feedback     jsonb,
  fsrs_log     jsonb,                                           -- ts-fsrs ReviewLog
  latency_ms   integer check (latency_ms >= 0),
  created_at   timestamptz not null default now(),
  foreign key (card_id, user_id) references public.cards (id, user_id) on delete cascade,
  foreign key (quiz_item_id, user_id)
    references public.quiz_items (id, user_id) on delete set null (quiz_item_id),
  foreign key (session_id, user_id)
    references public.quiz_sessions (id, user_id) on delete set null (session_id)
);

create index review_logs_card_idx on public.review_logs (card_id, created_at);
create index review_logs_user_created_idx on public.review_logs (user_id, created_at);
create index review_logs_session_idx on public.review_logs (session_id) where session_id is not null;
create index review_logs_pending_idx on public.review_logs (judge_status) where judge_status = 'pending';


-- -----------------------------------------------------------------------------
-- 10. events — 가설 지표 (plan.md §9)
-- -----------------------------------------------------------------------------
create table public.events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null,
  props      jsonb not null default '{}'::jsonb,
  client_ts  timestamptz,
  created_at timestamptz not null default now()
);

create index events_name_created_idx on public.events (name, created_at);


-- =============================================================================
-- 11. 권한 + RLS
-- =============================================================================
-- anon(로그인 전)은 아무것도 못 한다. 익명 로그인 사용자도 role은 authenticated.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on function public.create_capture_token(text) from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.create_capture_token(text) to authenticated;

-- 소유자 전용 정책: 같은 모양이라 루프로 만든다
do $$
declare
  t text;
begin
  foreach t in array array[
    'capture_tokens','captures','candidates','expressions','senses',
    'contexts','cards','quiz_items','quiz_sessions','review_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy "%1$s_select_own" on public.%1$I for select to authenticated
                     using ((select auth.uid()) = user_id)$p$, t);
    execute format($p$create policy "%1$s_insert_own" on public.%1$I for insert to authenticated
                     with check ((select auth.uid()) = user_id)$p$, t);
    execute format($p$create policy "%1$s_update_own" on public.%1$I for update to authenticated
                     using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)$p$, t);
    execute format($p$create policy "%1$s_delete_own" on public.%1$I for delete to authenticated
                     using ((select auth.uid()) = user_id)$p$, t);
  end loop;
end;
$$;

-- profiles: 행은 트리거가 만든다. 앱은 읽기·수정만.
alter table public.profiles enable row level security;
revoke insert, delete on public.profiles from authenticated;
create policy "profiles_select_own" on public.profiles for select to authenticated
  using ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- events: 쌓기만 한다 (수정·삭제 불가)
alter table public.events enable row level security;
revoke update, delete on public.events from authenticated;
create policy "events_select_own" on public.events for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "events_insert_own" on public.events for insert to authenticated
  with check ((select auth.uid()) = user_id);


-- =============================================================================
-- 12. Storage: captures 버킷 (비공개, 경로 첫 폴더 = user_id)
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('captures', 'captures', false, 10485760,
        array['image/jpeg','image/png','image/heic','image/webp'])
on conflict (id) do nothing;

create policy "captures_bucket_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'captures' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "captures_bucket_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'captures' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "captures_bucket_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'captures' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "captures_bucket_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'captures' and (storage.foldername(name))[1] = (select auth.uid())::text);
