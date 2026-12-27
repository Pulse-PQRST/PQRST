-- 보안 점검에서 찾은 빈틈 (2026-12-27)
--   1. AI를 부르는 중에 계정을 지우면 그 비용이 하루 예산에서 빠지던 것
--   2. 로그인만 하면(익명 포함) DB를 제한 없이 채울 수 있던 것
-- 상한은 지금까지 가장 많이 쓴 날보다 네 배 넘게 크다 (한 사람 하루 이벤트 224개, 학습 20번)
-- 문서: docs/schema.md

-- 1. 부르는 중인 호출의 금액은 계정이 지워져도 남긴다. 끝난 호출은 llm.ts가 주인 없이 기록한다
alter table public.llm_holds drop constraint llm_holds_user_id_fkey;
alter table public.llm_holds
  add constraint llm_holds_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;

-- 2. 앱이 바로 쓰는 표의 하루 상한 ------------------------------------------------
create index events_user_created_idx on public.events (user_id, created_at);
create index events_created_idx on public.events (created_at);

-- 이벤트 하나는 지금 가장 긴 것이 271바이트다
alter table public.events drop constraint events_props_len;
alter table public.events add constraint events_props_len check (octet_length(props::text) <= 2000) not valid;

-- 넣은 뒤에 세서 넘었으면 그 요청을 통째로 되돌린다. 한 번에 여러 행을 넣어도 한 번만 센다
create function public.check_app_insert_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_over boolean;
begin
  if tg_table_name = 'events' then
    -- 계정은 여러 개 만들 수 있어서 전체도 본다
    select (select count(*) from public.events where user_id = v_uid and created_at > now() - interval '1 day') > 1000
        or (select count(*) from public.events where created_at > now() - interval '1 day') > 20000 into v_over;
  elsif tg_table_name = 'feedback' then
    select (select count(*) from public.feedback where user_id = v_uid and created_at > now() - interval '1 day') > 30
        or (select count(*) from public.feedback where created_at > now() - interval '1 day') > 2000 into v_over;
  else
    -- quiz_sessions. started_at은 앱이 정할 수 있다. local_date는 서버 날짜와 하루 안이다 (quiz_session_date)
    select count(*) > 300 into v_over
      from public.quiz_sessions where user_id = v_uid and local_date >= current_date - 1;
  end if;
  if v_over then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  return null;
end;
$$;
revoke execute on function public.check_app_insert_limit() from public, anon, authenticated;

-- 앱이 직접 넣을 때만 본다. 서버와 DB 함수가 남기는 이벤트까지 막으면 채점이나 저장이 실패한다
create trigger events_daily_limit after insert on public.events
  for each statement when (current_user = 'authenticated') execute function public.check_app_insert_limit();
create trigger feedback_daily_limit after insert on public.feedback
  for each statement when (current_user = 'authenticated') execute function public.check_app_insert_limit();
create trigger quiz_sessions_daily_limit after insert on public.quiz_sessions
  for each statement when (current_user = 'authenticated') execute function public.check_app_insert_limit();

-- 3. 공유 토큰은 create_capture_token으로만 만든다. 전에는 앱이 표에 바로 쓸 수 있어 개수와 이름 길이에 제한이 없었다
revoke insert, update, delete on public.capture_tokens from authenticated;
drop policy "capture_tokens_insert_own" on public.capture_tokens;
drop policy "capture_tokens_update_own" on public.capture_tokens;
drop policy "capture_tokens_delete_own" on public.capture_tokens;

create or replace function public.create_capture_token(p_label text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_token text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.capture_tokens'), hashtext(v_uid::text));
  if (select count(*) from public.capture_tokens where user_id = v_uid and created_at > now() - interval '1 day') >= 50 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  -- gen_random_uuid()는 CSPRNG 기반 122bit → 두 개 이어서 244bit
  v_token := 'pqc_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.capture_tokens (user_id, token_hash, label)
  values (v_uid, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), left(p_label, 40));
  return v_token;
end;
$$;

-- 4. Claude로 저장하기도 하루 200번 (한 번에 표현 10개까지)
create function public.check_import_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.captures'), hashtext(new.user_id::text));
  if (select count(*) from public.captures
       where user_id = new.user_id and source = 'llm_import' and created_at > now() - interval '1 day') >= 200 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_import_limit() from public, anon, authenticated;
create trigger captures_import_limit
  before insert on public.captures
  for each row when (new.source = 'llm_import')
  execute function public.check_import_limit();
