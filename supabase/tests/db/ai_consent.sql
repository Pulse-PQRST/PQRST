-- 개인정보·AI 전송 동의 (profiles.privacy_consent_at, ai_consent_at, quality_consent_at)와 동의 없는 AI 호출 막기 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/ai_consent.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
\ir lib/helpers.sql
insert into auth.users (id) values ('aaaaaaaa-0000-0000-0000-000000000001'), ('bbbbbbbb-0000-0000-0000-000000000002');

select pg_temp.check('new account has not consented',
  (select bool_and(ai_consent_at is null) from public.profiles
    where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002')));

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-0000-0000-000000000001", "role": "authenticated"}';
update public.profiles set ai_consent_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.profiles set ai_consent_at = now() where id = 'bbbbbbbb-0000-0000-0000-000000000002';
reset role;

select pg_temp.check('own consent is saved',
  (select ai_consent_at is not null from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.check('cannot consent for someone else',
  (select ai_consent_at is null from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000002'));

-- 개인정보 수집·이용 동의도 앱이 자기 행에 쓴다
set local role authenticated;
update public.profiles set privacy_consent_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;
select pg_temp.check('own privacy consent is saved',
  (select privacy_consent_at is not null from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

-- 품질 개선용 열람 동의(선택)는 앱이 자기 행에서 켜고 끈다. 남의 것은 바꾸지 못한다
select pg_temp.check('new account has not agreed to quality review',
  (select quality_consent_at is null from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));
set local role authenticated;
update public.profiles set quality_consent_at = now() where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.profiles set quality_consent_at = now() where id = 'bbbbbbbb-0000-0000-0000-000000000002';
reset role;
select pg_temp.check('own quality consent is saved',
  (select quality_consent_at is not null from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.check('cannot give quality consent for someone else',
  (select quality_consent_at is null from public.profiles where id = 'bbbbbbbb-0000-0000-0000-000000000002'));
set local role authenticated;
update public.profiles set quality_consent_at = null where id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;
select pg_temp.check('quality consent can be withdrawn',
  (select quality_consent_at is null from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

-- 동의한 계정만 AI를 부른다
select pg_temp.check('consented account can call AI',
  (public.llm_reserve('aaaaaaaa-0000-0000-0000-000000000001', 'claude-haiku-5-5', 10, 10) ->> 'hold') is not null);
select pg_temp.check('AI call without consent is blocked and holds nothing',
  public.llm_reserve('bbbbbbbb-0000-0000-0000-000000000002', 'claude-haiku-5-5', 10, 10) = '{"hold": null, "blocked": "consent"}'
  and not exists (select 1 from public.llm_holds where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'));
rollback;
