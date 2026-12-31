-- 안내 웹페이지(apps/site)의 문의
--   앱의 '의견 보내기'와 같은 표에 넣어 관리자 웹 '의견'에서 같이 본다. 계정이 없으니 답장받을 이메일을 받는다
-- 문서: docs/schema.md
alter table public.feedback
  alter column user_id drop not null,
  add column email        text check (email = lower(email) and length(email) <= 254),
  add column consented_at timestamptz;
-- 앱에서 온 글에는 user_id가, 웹에서 온 글에는 이메일과 동의한 시각이 있다
alter table public.feedback add constraint feedback_sender
  check ((user_id is not null and email is null) or (user_id is null and email is not null and consented_at is not null));

-- send_inquiry(email, body, consent) — 로그인 없이 부른다
--   한 시간 안에 같은 글을 다시 보내면 하나만 남긴다 (답을 받지 못해 다시 누른 것). 응답은 같다
create function public.send_inquiry(p_email text, p_body text, p_consent boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_body  text := btrim(p_body, E' \t\r\n');
begin
  if p_consent is not true then
    raise exception 'consent_required' using errcode = '22023';
  end if;
  if v_email is null or length(v_email) > 254
     or v_email !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if coalesce(v_body, '') = '' then
    raise exception 'body_required' using errcode = '22023';
  end if;
  if length(v_body) > 1000 then
    raise exception 'body_too_long' using errcode = '22023';
  end if;

  -- 한 번에 하나씩 세야 동시에 불러도 상한을 넘지 않는다. 앱에서 온 의견은 세지 않는다
  perform pg_advisory_xact_lock(hashtext('public.feedback:web'));
  if (select count(*) from public.feedback where user_id is null and created_at > now() - interval '1 day') >= 200 then
    raise exception 'daily_limit' using errcode = 'P0001';
  end if;

  insert into public.feedback (user_id, body, email, consented_at, platform)
  select null, v_body, v_email, now(), 'web'
   where not exists (select 1 from public.feedback f
                      where f.user_id is null and f.email = v_email and f.body = v_body and f.created_at > now() - interval '1 hour');
end;
$$;
revoke execute on function public.send_inquiry(text, text, boolean) from public;
grant execute on function public.send_inquiry(text, text, boolean) to anon, authenticated;
