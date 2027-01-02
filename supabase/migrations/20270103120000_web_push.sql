-- 임시 웹앱의 복습 알림 (docs/web-temp-plan.md 3)
--   알림 계획은 앱과 같은 notify-plan.ts가 기기에서 만들고, 서버는 시각이 된 것만 보낸다 (Edge Function push-send)
--   비밀 값(Vault push_send_url, push_send_secret)이 없으면 정기 실행은 아무것도 하지 않는다
-- 문서: docs/schema.md
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 브라우저가 준 푸시 주소와 암호화 키. 주소는 사용자가 보낸 값이라 Apple과 Google의 푸시 서버만 받는다
create table public.push_subscriptions (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  endpoint   text not null unique
             check (length(endpoint) <= 1000 and endpoint ~ '^https://([a-z0-9-]+\.push\.apple\.com|fcm\.googleapis\.com)/'),
  p256dh     text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth       text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  updated_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

create table public.push_queue (
  id      bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  send_at timestamptz not null,
  title   text not null check (length(title) between 1 and 120),
  body    text not null check (length(body) <= 300),
  kind    text not null check (kind in ('expression', 'streak')),
  copy    text not null check (length(copy) <= 40),
  sent_at timestamptz
);
create index push_queue_user on public.push_queue (user_id);
create index push_queue_due on public.push_queue (send_at) where sent_at is null;

-- 앱은 아래 RPC로만 쓴다
alter table public.push_subscriptions enable row level security;
alter table public.push_queue enable row level security;
revoke all on public.push_subscriptions, public.push_queue from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.push_queue to service_role;

-- 이 기기로 알림을 받는다. 같은 기기에서 계정을 바꾸면 새 계정의 것이 된다. 한 사람에 5대까지, 넘으면 오래된 것부터 지운다
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
  delete from public.push_subscriptions s
   where s.user_id = v_uid
     and s.id not in (select x.id from public.push_subscriptions x where x.user_id = v_uid
                       order by (x.endpoint = p_endpoint) desc, x.updated_at desc, x.id desc limit 5);
end;
$$;

-- 이 기기로는 그만 받는다 (로그아웃). 남은 기기가 없으면 보낼 것도 지운다
create function public.delete_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where user_id = v_uid and endpoint = p_endpoint;
  if not exists (select 1 from public.push_subscriptions where user_id = v_uid) then
    delete from public.push_queue where user_id = v_uid and sent_at is null;
  end if;
end;
$$;

-- 아직 보내지 않은 알림을 모두 새 계획으로 바꾼다. 넣은 수를 돌려준다
--   p_items: [{"at": 시각, "title", "body", "kind", "copy"}] 40개까지. 지났거나 9일보다 먼 것은 넣지 않는다
create function public.sync_push_plan(p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'invalid_plan' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 40 then
    raise exception 'plan_too_long' using errcode = '22023';
  end if;
  -- 두 번 겹쳐 불러도 계획이 두 벌 남지 않게
  perform pg_advisory_xact_lock(hashtext('public.push_queue'), hashtext(v_uid::text));
  delete from public.push_queue where user_id = v_uid and sent_at is null;
  insert into public.push_queue (user_id, send_at, title, body, kind, copy)
  select v_uid, i.at, i.title, i.body, i.kind, i.copy
    from jsonb_to_recordset(p_items) as i(at timestamptz, title text, body text, kind text, copy text)
   where i.at between now() and now() + interval '9 days'
     and exists (select 1 from public.push_subscriptions s where s.user_id = v_uid);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 시각이 된 것을 집는다. 집은 것은 보낸 것으로 적어서 겹쳐 실행돼도 두 번 보내지 않는다
--   30분 넘게 늦은 것은 보내지 않고 지운다. 보낸 기록은 7일 뒤에 지운다
create function public.claim_push(p_limit integer)
returns table (subscription_id bigint, endpoint text, p256dh text, auth text, title text, body text, kind text, copy text)
language plpgsql
set search_path = ''
as $$
begin
  delete from public.push_queue q
   where (q.sent_at is null and q.send_at < now() - interval '30 minutes') or q.sent_at < now() - interval '7 days';
  return query
  with due as (
    select q.id from public.push_queue q
     where q.sent_at is null and q.send_at <= now()
     order by q.send_at, q.id
     limit p_limit
       for update skip locked
  ), hit as (
    update public.push_queue q set sent_at = now() from due where q.id = due.id
    returning q.user_id, q.title, q.body, q.kind, q.copy
  )
  select s.id, s.endpoint, s.p256dh, s.auth, h.title, h.body, h.kind, h.copy
    from hit h join public.push_subscriptions s on s.user_id = h.user_id;
end;
$$;

-- 5분마다. 보낼 것이 있을 때만 push-send를 부른다
create function public.push_tick()
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (select 1 from public.push_queue where sent_at is null and send_at <= now()) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'push_send_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_send_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end;
$$;

revoke execute on function
  public.save_push_subscription(text, text, text), public.delete_push_subscription(text), public.sync_push_plan(jsonb),
  public.claim_push(integer), public.push_tick()
  from public, anon, authenticated;
grant execute on function
  public.save_push_subscription(text, text, text), public.delete_push_subscription(text), public.sync_push_plan(jsonb)
  to authenticated;
grant execute on function public.claim_push(integer) to service_role;

select cron.schedule('push-send', '*/5 * * * *', 'select public.push_tick()');
