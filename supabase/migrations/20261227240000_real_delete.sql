-- 지운 글, 표현, 뜻의 내용을 서버에서도 바로 지운다
--   행은 남기고 내용만 지운다. 복습 기록(점수, 날짜)과 저장 수가 사라지면 연속학습, 오늘 푼 문제 수, 자동 난이도, 하루 저장 한도가 틀어진다
--   사진 파일은 SQL로 지울 수 없다. 앱이 purged_photos()로 받아 지운다. 실패하면 다음에 앱을 켤 때 다시 지운다
--   이 마이그레이션 전에 지운 것은 건드리지 않는다 (docs/questions/feat-real-delete-consent-view.md)

alter table public.captures add column purged_at timestamptz;
comment on column public.captures.purged_at is '글과 분석 결과를 지운 시각. 사진 파일은 앱이 뒤이어 지운다';

-- ---------- 글 ----------
create function public.captures_purge() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_used boolean;
begin
  if old.purged_at is not null and old.dismissed_at is not null and new.dismissed_at is null then
    raise exception 'already_deleted' using errcode = 'P0002';
  end if;
  if new.purged_at is null and (new.dismissed_at is null or old.dismissed_at is not null) then
    return new;
  end if;
  -- 분석 중에 지웠으면 분석이 끝날 때 다시 들어오는 내용도 여기서 지워진다
  new.purged_at  := coalesce(new.purged_at, now());
  new.raw_text   := null;
  new.llm_output := null;
  new.source_app := null;
  -- 자동 저장된 표현이 남아 있으면 그 후보는 둔다. 상세 화면과 퀴즈가 예문에 나온 형태를 여기서 찾는다
  v_used := public.capture_in_use(new.id);
  update public.candidates
     set expression = '', base_form = null, senses = '[]', tags = null, quiz_seed = null,
         context_sentence = null, context_translation = null
   where capture_id = new.id and expression <> '' and not (v_used and state = 'saved');
  return new;
end;
$$;

-- 이 글에서 저장한 표현이 하나라도 남아 있는지
create function public.capture_in_use(p_id uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.contexts x
      join public.senses s      on s.id = x.sense_id and s.deleted_at is null
      join public.expressions e on e.id = s.expression_id and e.deleted_at is null
     where x.capture_id = p_id);
$$;

create trigger captures_purge before update on public.captures
  for each row execute function public.captures_purge();

-- ---------- 뜻 ----------
create function public.deleted_blank() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'senses' then
    if new.deleted_at is null then
      if old.meaning = '' then raise exception 'already_deleted' using errcode = 'P0002'; end if;
      return new;
    end if;
    new.meaning := '';
    new.grammar := '{}';
    new.reading := null;
    new.tip     := null;
  else
    if new.deleted_at is null then
      if old.text = '' then raise exception 'already_deleted' using errcode = 'P0002'; end if;
      return new;
    end if;
    new.text      := '';
    new.base_form := null;
  end if;
  return new;
end;
$$;

create function public.senses_purge() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_captures uuid[];
begin
  update public.quiz_items
     set prompt = '{}', accepted_answers = '{}', model_answer = null, status = 'retired'
   where sense_id = new.id;
  update public.review_logs set answer_text = null, feedback = null, result = null
   where card_id in (select id from public.cards where sense_id = new.id);
  select array_agg(distinct capture_id) into v_captures
    from public.contexts where sense_id = new.id and capture_id is not null;
  update public.contexts set sentence = null, translation = null, source_app = null where sense_id = new.id;
  -- 저장한 표현이 하나도 안 남은 글은 앱 어디에서도 볼 수 없다. 검토 목록에 있는 글은 거기서 지울 수 있어 둔다
  update public.captures c set purged_at = now()
   where c.id = any (v_captures) and (c.reviewed_at is not null or c.dismissed_at is not null)
     and not public.capture_in_use(c.id);
  return null;
end;
$$;

create trigger senses_deleted_blank before update on public.senses
  for each row when (old.deleted_at is not null or new.deleted_at is not null) execute function public.deleted_blank();
create trigger senses_purge after update on public.senses
  for each row when (new.deleted_at is not null and old.meaning <> '') execute function public.senses_purge();

-- ---------- 표현 ----------
create function public.expressions_purge() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.senses set deleted_at = coalesce(deleted_at, now()) where expression_id = new.id and meaning <> '';
  delete from public.expression_tags where expression_id = new.id;
  return null;
end;
$$;

create trigger expressions_deleted_blank before update on public.expressions
  for each row when (old.deleted_at is not null or new.deleted_at is not null) execute function public.deleted_blank();
create trigger expressions_purge after update on public.expressions
  for each row when (new.deleted_at is not null and old.text <> '') execute function public.expressions_purge();

revoke execute on function public.captures_purge(), public.capture_in_use(uuid), public.deleted_blank(),
  public.senses_purge(), public.expressions_purge() from public, anon, authenticated;

-- ---------- 사진 ----------
-- 글은 지웠는데 아직 저장소에 남은 내 사진
create function public.purged_photos() returns setof text
language sql stable security definer set search_path = '' as $$
  select c.image_path from public.captures c
    join storage.objects o on o.bucket_id = 'captures' and o.name = c.image_path
   where c.user_id = (select auth.uid()) and c.purged_at is not null
   limit 100;
$$;
revoke execute on function public.purged_photos() from public, anon;
grant execute on function public.purged_photos() to authenticated;

-- ---------- 뜻 추가 ----------
-- 지울 뜻(p_replacing)과는 겹쳐도 된다. 지운 뜻을 되살릴 수 없어서 앱이 추가를 모두 마친 뒤에 지운다
drop function public.add_sense(uuid, text, text);
create function public.add_sense(p_expression_id uuid, p_meaning text, p_example text default null, p_replacing uuid[] default '{}')
returns uuid
language plpgsql security definer set search_path = '' as $$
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
  if exists (select 1 from public.senses s
              where s.expression_id = v_expr.id and s.deleted_at is null
                and s.id <> all (coalesce(p_replacing, '{}'))
                and public.meaning_parts(s.meaning) && public.meaning_parts(v_meaning)) then
    raise exception 'sense_exists' using errcode = '23505';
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
revoke execute on function public.add_sense(uuid, text, text, uuid[]) from public, anon;
grant execute on function public.add_sense(uuid, text, text, uuid[]) to authenticated;
