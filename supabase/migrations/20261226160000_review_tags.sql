-- 검토에서 태그: 추출이 후보마다 기본 태그를 제안하고, 저장할 때 표현에 바로 붙인다
--   지금까지는 저장 뒤 새 문장을 만드는 호출이 골라서 검토에서 볼 수 없었다. 제안이 없으면(tags가 null) 지금처럼 그때 고른다
-- 문서: docs/schema.md

-- 제안한 기본 태그의 key. []는 '맞는 태그 없음', null은 '아직 안 골랐음'(이 마이그레이션 전의 후보, MCP로 넣은 후보)
alter table public.candidates add column tags text[];

-- confirm_with_tags(user, payload) — apply_confirm으로 저장하고 items[].tags를 같은 트랜잭션에서 붙인다
--   tags: [{ref, source}]. ref는 기본 태그의 key나 내 태그의 id
--   - 새 표현: 전부 붙이고 자동 태그를 끝낸다. []면 태그 없이 끝난다
--   - 있던 표현: 직접 붙인 것(user)만 더한다. 떼지 않는다. 검토는 저장한 표현인지 알려 주지 않으므로 제안을 뗀 것이 지금 태그를 떼라는 뜻은 아니다
--   검토하는 사이에 지운 태그와 '기본 덱'은 건너뛴다. 태그 때문에 저장이 실패하지 않게
create function public.confirm_with_tags(p_user_id uuid, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_out  jsonb := public.apply_confirm(p_user_id, p_payload);
  v_expr uuid;
  v_new  boolean;
  v_item record;
begin
  for v_item in
    select x.value -> 'tags' as tags, v_out -> 'items' -> (x.n::integer - 1) as saved
      from jsonb_array_elements(p_payload -> 'items') with ordinality x(value, n)
     where jsonb_typeof(x.value -> 'tags') = 'array'
  loop
    v_expr := (v_item.saved ->> 'expression_id')::uuid;
    v_new := v_item.saved ->> 'outcome' = 'new';
    insert into public.expression_tags (expression_id, tag_id, user_id, source)
    select v_expr, t.id, p_user_id, r.value ->> 'source'
      from jsonb_array_elements(v_item.tags) r
      join public.tags t on (t.key = r.value ->> 'ref' and t.key <> 'deck')
                         or (t.user_id = p_user_id and t.id::text = r.value ->> 'ref')
     where v_new or r.value ->> 'source' = 'user'
    on conflict do nothing;
    if v_new then
      update public.expressions set auto_tagged_at = now() where id = v_expr;
    end if;
  end loop;
  return v_out;
end;
$$;
revoke execute on function public.confirm_with_tags(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.confirm_with_tags(uuid, jsonb) to service_role;
