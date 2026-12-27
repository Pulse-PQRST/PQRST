-- 올리기 상한, 공유 토큰 폐기, 연결된 앱 주소, 모르는 모델 가격, 관리자 통계 테스트 (20261227180000). 전부 rollback한다
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v21_server_limits.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;
create function pg_temp.fails(q text) returns text language plpgsql as $$
begin
  execute q;
  return null;
exception when others then
  return sqlerrm;
end $$;

insert into auth.users (id, raw_app_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '{}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '{"role":"dev"}'),
  ('cccccccc-0000-0000-0000-000000000003', '{}');

-- 하루 상한 ----------------------------------------------------------------------
create function pg_temp.send(u text, src text, n integer, at timestamptz default now()) returns void language sql as $$
  insert into public.captures (user_id, lang, source, created_at) select u::uuid, 'en', src, at from generate_series(1, n) $$;

select pg_temp.send('aaaaaaaa-0000-0000-0000-000000000001', 'share_image', 30, date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul' - interval '1 second');
select pg_temp.check('어제 보낸 것은 세지 않음', not public.capture_limit_reached('aaaaaaaa-0000-0000-0000-000000000001', true));
select pg_temp.send('aaaaaaaa-0000-0000-0000-000000000001', 'in_app_image', 29);
select pg_temp.check('사진 29장까지는 됨', not public.capture_limit_reached('aaaaaaaa-0000-0000-0000-000000000001', true));
select pg_temp.send('aaaaaaaa-0000-0000-0000-000000000001', 'share_image', 1);
select pg_temp.check('30장이면 사진은 막고 글은 됨',
  public.capture_limit_reached('aaaaaaaa-0000-0000-0000-000000000001', true)
  and not public.capture_limit_reached('aaaaaaaa-0000-0000-0000-000000000001', false));
select pg_temp.check('동시에 온 사진은 넣을 때 막힘',
  pg_temp.fails($q$select pg_temp.send('aaaaaaaa-0000-0000-0000-000000000001', 'share_image', 1)$q$) = 'daily_limit');
select pg_temp.send('aaaaaaaa-0000-0000-0000-000000000001', 'share_text', 70);
select pg_temp.check('사진과 글을 합쳐 100건', public.capture_limit_reached('aaaaaaaa-0000-0000-0000-000000000001', false)
  and pg_temp.fails($q$select pg_temp.send('aaaaaaaa-0000-0000-0000-000000000001', 'in_app_text', 1)$q$) = 'daily_limit');
select pg_temp.send('aaaaaaaa-0000-0000-0000-000000000001', 'llm_import', 1);
select pg_temp.check('다른 사람과는 상관없음', not public.capture_limit_reached('cccccccc-0000-0000-0000-000000000003', true));
select pg_temp.send('bbbbbbbb-0000-0000-0000-000000000002', 'in_app_image', 101);
select pg_temp.check('dev는 제한 없음', not public.capture_limit_reached('bbbbbbbb-0000-0000-0000-000000000002', true));
update public.app_settings set value = 'null' where key in ('user_daily_captures', 'user_daily_photos');
select pg_temp.check('null이면 제한 없음', not public.capture_limit_reached('aaaaaaaa-0000-0000-0000-000000000001', true));

-- 공유 토큰과 연결된 앱 -------------------------------------------------------------
insert into auth.oauth_clients (id, registration_type, redirect_uris, grant_types, client_type, token_endpoint_auth_method) values
  ('c1000000-0000-0000-0000-000000000001', 'dynamic', 'https://claude.ai/cb', 'authorization_code', 'public', 'none'),
  ('c1000000-0000-0000-0000-000000000002', 'dynamic', 'https://other.example/cb', 'authorization_code', 'public', 'none');
insert into auth.oauth_consents (id, user_id, client_id, scopes) values
  (gen_random_uuid(), 'aaaaaaaa-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000001', 'openid'),
  (gen_random_uuid(), 'cccccccc-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000002', 'openid');
insert into public.capture_tokens (user_id, token_hash) values
  ('aaaaaaaa-0000-0000-0000-000000000001', encode(sha256('mine'), 'hex')),
  ('aaaaaaaa-0000-0000-0000-000000000001', encode(sha256('my other phone'), 'hex')),
  ('cccccccc-0000-0000-0000-000000000003', encode(sha256('theirs'), 'hex'));

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated"}', true),
       set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
set local role authenticated;
select pg_temp.check('내가 허용한 앱의 주소만 보임',
  (select array_agg(redirect_uris) = array['https://claude.ai/cb'] from public.connected_app_uris()));
select public.revoke_capture_token('mine'), public.revoke_capture_token('theirs');
reset role;
select pg_temp.check('내 이 기기 토큰만 폐기됨',
  (select array_agg(token_hash) = array[encode(sha256('mine'), 'hex')] from public.capture_tokens where revoked_at is not null));

-- 가격을 모르는 모델 ----------------------------------------------------------------
insert into public.llm_prices (model, effective_from, input, output, cache_read, cache_write) values
  ('pricey', '2026-01-01', 5, 25, 0.5, 6.25), ('pricey', '2999-01-01', 9, 99, 1, 9);
select pg_temp.check('아는 모델은 제 가격', (public.llm_price('claude-haiku-5-5', current_date)).output = 0.5
  and (public.llm_price('pricey', current_date)).output = 25);
delete from public.llm_prices where effective_from > current_date;
select pg_temp.check('모르는 모델은 가장 비싼 가격', (public.llm_price('claude-new', current_date)).output = 25);
insert into public.llm_calls (user_id, fn, model, output_tokens, ok) values (null, 'analyze', 'claude-new', 100000, true);
select pg_temp.check('쓴 돈도 그 가격으로', (select cost_usd = 2.5 from public.llm_calls where model = 'claude-new'));
delete from public.llm_calls; delete from public.llm_holds;
select pg_temp.check('한도도 그 가격으로 걸림',
  public.llm_reserve('aaaaaaaa-0000-0000-0000-000000000001', 'claude-new', 0, 100000) ->> 'blocked' is not null);

-- 관리자 통계 --------------------------------------------------------------------
update public.profiles set onboarded_at = now(), notification_settings = '{"enabled":"x","auto_time":1,"times":"y","skipped":null}'
 where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.profiles set onboarded_at = now(), notification_settings = '{"enabled":true,"times":["09:00"]}'
 where id = 'cccccccc-0000-0000-0000-000000000003';
select pg_temp.check('이상한 알림 설정이 있어도 열림',
  (select users >= 2 and enabled >= 1 and custom_times >= 1 from admin.notification_settings));

insert into public.captures (user_id, lang, source, status, created_at, analysis_started_at, analyzed_at) values
  ('cccccccc-0000-0000-0000-000000000003', 'ja', 'in_app_text', 'done', '2020-01-01', '2020-01-02 00:00:00', '2020-01-02 00:00:07');
select pg_temp.check('분석 시간은 다시 시작한 때부터',
  (select p50_secs = 7 from admin.capture_latency_daily where day = '2020-01-01')
  and (select p95_secs = 7 from admin.capture_stats where day = '2020-01-01' and lang = 'ja'));

-- 퀴즈 완료 이벤트 -----------------------------------------------------------------
insert into public.quiz_sessions (id, user_id, local_date) values
  ('5e550000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', current_date);
set local role authenticated;
select public.complete_quiz_session('5e550000-0000-0000-0000-000000000001');
select pg_temp.check('다시 불러도 결과는 옴',
  public.complete_quiz_session('5e550000-0000-0000-0000-000000000001') ? 'streak_days');
reset role;
select pg_temp.check('완료 이벤트는 한 번', (select count(*) = 1 from public.events
  where name = 'quiz_completed' and props ->> 'session_id' = '5e550000-0000-0000-0000-000000000001'));

rollback;
