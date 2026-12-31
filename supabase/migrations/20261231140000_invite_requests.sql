-- 안내 웹페이지(apps/site)의 iPhone 초대 신청
--   이메일을 받아 두면 팀이 목록을 보고 TestFlight에 초대한다. 초대한 뒤 invited_at을 채운다
--   계정과 이어지지 않은 이메일이라, 계정을 지워도 여기 남는다. 테스트가 끝나면 표를 비운다
-- 문서: docs/schema.md
create table public.invite_requests (
  id           bigint generated always as identity primary key,
  email        text not null unique check (email = lower(email) and length(email) <= 254),
  consented_at timestamptz not null,
  invited_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index invite_requests_created_idx on public.invite_requests (created_at);

-- 웹페이지는 표를 직접 못 읽고 못 쓴다. 아래 RPC로만 남긴다
alter table public.invite_requests enable row level security;
revoke all on public.invite_requests from public, anon, authenticated;
grant all on public.invite_requests to service_role;

-- request_invite(email, consent) — 로그인 없이 부른다
--   이미 신청한 이메일이어도 오류를 내지 않는다. 누가 신청했는지 알아낼 수 없게 하려는 것이다
create function public.request_invite(p_email text, p_consent boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
begin
  if p_consent is not true then
    raise exception 'consent_required' using errcode = '22023';
  end if;
  if v_email is null or length(v_email) > 254
     or v_email !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  -- 한 번에 하나씩 세야 동시에 불러도 상한을 넘지 않는다
  perform pg_advisory_xact_lock(hashtext('public.invite_requests'));
  if (select count(*) from public.invite_requests where created_at > now() - interval '1 day') >= 300 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;

  insert into public.invite_requests (email, consented_at)
  values (v_email, now())
  on conflict (email) do nothing;
end;
$$;
revoke execute on function public.request_invite(text, boolean) from public;
grant execute on function public.request_invite(text, boolean) to anon, authenticated;
