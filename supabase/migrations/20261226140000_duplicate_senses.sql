-- '뜻 추가'(add_sense)에서 이미 있는 뜻은 넣지 않는다. 테이블과 기존 데이터는 그대로
--   저장(/confirm, 자동 저장)의 같은 확인은 supabase/functions/_shared/confirm.ts의 matchOwnedSenses가 한다

-- 뜻풀이를 쉼표·가운뎃점·쌍반점으로 나눈다. 괄호 안에서는 나누지 않는다. TS의 meaningParts와 같은 규칙
create function public.meaning_parts(t text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}')
    from regexp_split_to_table(public.normalize_expression(t), '[,、;·](?![^(]*\))') as x
$$;
revoke execute on function public.meaning_parts(text) from public, anon;
grant execute on function public.meaning_parts(text) to authenticated, service_role;

-- 뜻풀이가 하나라도 겹치는 뜻이 있으면 sense_exists. 나머지는 20261213180000과 같다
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
  if exists (select 1 from public.senses s
              where s.expression_id = v_expr.id and s.deleted_at is null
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
revoke execute on function public.add_sense(uuid, text, text) from public, anon;
grant execute on function public.add_sense(uuid, text, text) to authenticated;
