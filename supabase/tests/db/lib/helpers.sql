-- 모든 DB 테스트가 같이 쓰는 함수. 테스트마다 begin 바로 뒤에 \ir로 불러오고 rollback과 함께 사라진다
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;

create function pg_temp.expect_fail(label text, stmt text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok    %  (%)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL  % — should have errored', label;
end $$;

-- 오류 문구에 want가 들어 있는지까지 본다
create function pg_temp.expect_fail(label text, stmt text, want text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm not like '%' || want || '%' then raise exception 'FAIL  % — got %', label, sqlerrm; end if;
    raise notice 'ok    %  (%)', label, sqlerrm; return;
  end;
  raise exception 'FAIL  % — should have errored', label;
end $$;

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
end $$;
