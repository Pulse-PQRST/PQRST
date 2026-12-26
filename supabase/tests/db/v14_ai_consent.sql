-- AI 전송 동의 (profiles.ai_consent_at) 테스트. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v14_ai_consent.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;
create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;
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
rollback;
