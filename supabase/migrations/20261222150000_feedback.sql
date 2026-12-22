-- 의견 보내기 (설정 맨 아래)
--   앱은 자기 이름으로 쓰기만 한다. 읽는 것은 관리자(service_role, 대시보드)만
-- 문서: docs/schema.md
create table public.feedback (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body        text not null check (length(btrim(body)) > 0 and length(body) <= 1000),
  platform    text check (length(platform) <= 20),
  app_version text check (length(app_version) <= 40),
  created_at  timestamptz not null default now()
);
create index feedback_created_idx on public.feedback (created_at desc);
create index feedback_user_idx on public.feedback (user_id);

alter table public.feedback enable row level security;
revoke all on public.feedback from public, anon, authenticated;
-- user_id·created_at은 앱이 정하지 못한다 (기본값)
grant insert (body, platform, app_version) on public.feedback to authenticated;
grant all on public.feedback to service_role;
create policy "feedback_insert_own" on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()));
