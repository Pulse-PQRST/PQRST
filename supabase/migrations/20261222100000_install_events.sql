-- 계정이 생기기 전(온보딩) 로그
--   계정은 온보딩 끝에서 만들어서, 그 전에 나간 사람은 events에 남지 않았다.
--   앱이 설치마다 만든 임의의 install_id로 install_events에 남기고, 계정이 생기면 user_id를 이어 붙인다.
--   이메일 같은 개인정보는 넣지 않는다 (props 칸은 아래에서 고른 것만 남김)
-- 문서: docs/schema.md
create table public.install_events (
  id         bigint generated always as identity primary key,
  install_id uuid not null,
  user_id    uuid references auth.users (id) on delete cascade,
  name       text not null check (name in ('install_opened', 'onboarding_view', 'account_submit', 'onboarding_done')),
  props      jsonb not null default '{}'::jsonb,
  client_ts  timestamptz,
  created_at timestamptz not null default now()
);
create index install_events_install_idx on public.install_events (install_id, created_at);
create index install_events_user_idx on public.install_events (user_id) where user_id is not null;

-- 앱은 표를 직접 못 읽고 못 쓴다. 아래 RPC로만 남긴다
alter table public.install_events enable row level security;
revoke all on public.install_events from public, anon, authenticated;
grant all on public.install_events to service_role;

-- log_install_events(install_id, events) — 로그인 전(anon)에도 부를 수 있는 유일한 RPC
--   events: [{name, props, client_ts}] 최대 20개, 설치마다 최대 300행. 모르는 이름은 버린다
--   로그인한 상태로 부르면 그 설치의 주인 없는 행에 user_id를 채운다 (events가 비어 있어도 됨)
create or replace function public.log_install_events(p_install_id uuid, p_events jsonb default '[]'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_have integer;
begin
  if p_install_id is null or jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'invalid_events' using errcode = '22023';
  end if;

  select count(*) into v_have from public.install_events where install_id = p_install_id;
  insert into public.install_events (install_id, user_id, name, props, client_ts)
  select p_install_id, v_uid, x.value ->> 'name',
         -- 아는 칸만, 짧은 값만
         coalesce((select jsonb_object_agg(k.key, k.value)
                     from jsonb_each(case when jsonb_typeof(x.value -> 'props') = 'object' then x.value -> 'props' else '{}'::jsonb end) k
                    where k.key in ('platform', 'dev', 'step', 'index', 'lang', 'mode', 'result', 'account')
                      and length(k.value::text) <= 60), '{}'::jsonb),
         -- 기기 시계가 이상하면 버림
         case when pg_input_is_valid(x.value ->> 'client_ts', 'timestamptz')
               and (x.value ->> 'client_ts')::timestamptz between now() - interval '30 days' and now() + interval '5 minutes'
              then (x.value ->> 'client_ts')::timestamptz end
    from jsonb_array_elements(p_events) with ordinality x
   where x.value ->> 'name' in ('install_opened', 'onboarding_view', 'account_submit', 'onboarding_done')
   order by x.ordinality
   limit greatest(0, 300 - v_have);

  if v_uid is not null then
    update public.install_events set user_id = v_uid where install_id = p_install_id and user_id is null;
  end if;
end;
$$;
revoke execute on function public.log_install_events(uuid, jsonb) from public;
grant execute on function public.log_install_events(uuid, jsonb) to anon, authenticated;


-- 관리자 view ---------------------------------------------------------------
-- 설치마다 한 줄: 처음 연 때, 마지막으로 본 단계, 끝냈는지. 개발 빌드(props.dev)와 통계 제외 사용자는 뺀다
create or replace view admin.installs as
select i.install_id,
       (min(coalesce(i.client_ts, i.created_at)) at time zone 'Asia/Seoul')::date as day,
       max(i.props ->> 'platform') as platform,
       (array_agg(i.props ->> 'step' order by coalesce(i.client_ts, i.created_at) desc, i.id desc)
          filter (where i.name = 'onboarding_view'))[1] as last_step,
       bool_or(i.name = 'onboarding_done') as done,
       max(i.props ->> 'account') filter (where i.name = 'onboarding_done') as account,
       (array_agg(i.user_id) filter (where i.user_id is not null))[1] as user_id
  from public.install_events i
 group by i.install_id
having not bool_or(coalesce(i.props ->> 'dev', 'false') = 'true')
   and not coalesce(bool_or(i.user_id in (select user_id from admin.excluded_users)), false);

-- 온보딩 퍼널: 처음 연 날·단계별로 그 단계를 본 설치 수. step_no 0 = 앱을 엶, 9 = 온보딩을 끝냄
create or replace view admin.install_funnel as
with ev as (
  select i.day, i.install_id,
         case e.name when 'install_opened' then 0 when 'onboarding_done' then 9 else (e.props ->> 'index')::integer end as step_no,
         case e.name when 'install_opened' then 'open' when 'onboarding_done' then 'done' else e.props ->> 'step' end as step
    from admin.installs i
    join public.install_events e on e.install_id = i.install_id
   where e.name in ('install_opened', 'onboarding_done')
      or (e.name = 'onboarding_view' and e.props ->> 'index' ~ '^[1-8]$')
)
select day, step_no, step, count(distinct install_id) as installs
  from ev
 group by 1, 2, 3;

grant select on admin.installs, admin.install_funnel to service_role;
revoke all on admin.installs, admin.install_funnel from public, anon, authenticated;
