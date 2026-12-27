-- 스키마 v1 동작 테스트 — 실패하면 psql이 0이 아닌 코드로 끝난다. 전부 rollback.
--   psql "$(supabase status -o env | sed -n 's/^DB_URL="\(.*\)"/\1/p')" -v ON_ERROR_STOP=1 -f supabase/tests/db/schema_v1.sql
\set ON_ERROR_STOP 1
\o /dev/null
begin;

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

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL  %', label; end if;
  raise notice 'ok    %', label;
end $$;

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
end $$;

grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'),
  ('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.check('profiles auto-created by trigger',
  (select count(*) from public.profiles where id in ('aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002')) = 2);

-- ---------------- user A ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');

select public.create_capture_token('ci') as tok \gset
select pg_temp.check('create_capture_token returns pqc_ token and stores only its hash',
  :'tok' like 'pqc_%' and length(:'tok') = 68
  and exists (select 1 from capture_tokens where token_hash = encode(sha256(convert_to(:'tok', 'UTF8')), 'hex'))
  and not exists (select 1 from capture_tokens where token_hash = :'tok'));

-- v3부터 학습 데이터 쓰기는 서버(service_role)만 — Edge Function처럼 쓴다 (user_id 기본값은 같은 JWT)
set local role service_role;
insert into captures (id, lang, source, raw_text)
  values ('c0000000-0000-0000-0000-000000000001', 'es', 'share_text', '¿Me pasas la papa, papá?');
insert into candidates (capture_id, expression, senses)
  values ('c0000000-0000-0000-0000-000000000001', 'Papá ', '[{"meaning":"아빠","in_context":true,"matched_sense_id":null}]');
select pg_temp.check('candidate norm_key normalized (accent kept)', (select norm_key from candidates) = 'papá');

insert into expressions (id, lang, text) values ('e0000000-0000-0000-0000-000000000001', 'es', 'papá');
insert into expressions (id, lang, text) values ('e0000000-0000-0000-0000-000000000002', 'es', 'papa');
insert into expressions (lang, text) values ('en', 'papá');
select pg_temp.expect_fail('dup norm_key: case/space', $q$insert into expressions (lang, text) values ('es', '  PAPÁ ')$q$);
select pg_temp.expect_fail('dup norm_key: NFD form', $q$insert into expressions (lang, text) values ('es', 'papa' || U&'\0301')$q$);

insert into senses (id, expression_id, meaning)
  values ('50000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', '아빠');
insert into contexts (id, sense_id, sentence, source, capture_id)
  values ('c1000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001',
          '¿Me pasas la papa, papá?', 'share_text', 'c0000000-0000-0000-0000-000000000001');
select pg_temp.expect_fail('context needs an existing sense',
  $q$insert into contexts (sense_id, source) values (gen_random_uuid(), 'manual')$q$);
insert into cards (id, sense_id) values ('ca000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001');
select pg_temp.expect_fail('second card for same sense', $q$insert into cards (sense_id) values ('50000000-0000-0000-0000-000000000001')$q$);
insert into quiz_items (id, sense_id, type, context_id, accepted_answers)
  values ('d0000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'cloze_saved',
          'c1000000-0000-0000-0000-000000000001', '{papá}');
insert into quiz_sessions (id, local_date) values ('5e000000-0000-0000-0000-000000000001', '2026-12-13');
insert into review_logs (card_id, quiz_item_id, session_id, rating, is_correct, judged_by, answer_text)
  values ('ca000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001',
          '5e000000-0000-0000-0000-000000000001', 3, true, 'rule', 'papa');
insert into contexts (sense_id, sentence, source)
  values ('50000000-0000-0000-0000-000000000001', 'Mi papá cocina.', 'in_app_text');
insert into review_logs (card_id, rating, judged_by) values ('ca000000-0000-0000-0000-000000000001', 1, 'resave');
select pg_temp.expect_fail('answer_text > 500',
  $q$insert into review_logs (card_id, rating, judged_by, answer_text) values ('ca000000-0000-0000-0000-000000000001', 1, 'rule', repeat('x',501))$q$);
select pg_temp.expect_fail('rating 5', $q$insert into review_logs (card_id, rating, judged_by) values ('ca000000-0000-0000-0000-000000000001', 5, 'rule')$q$);
select pg_temp.expect_fail('share_text > 300', $q$insert into captures (lang, source, raw_text) values ('es','share_text', repeat('a',301))$q$);
insert into captures (lang, source, raw_text) values ('es', 'llm_import', repeat('a', 301));
select pg_temp.expect_fail('bad source', $q$insert into captures (lang, source) values ('es','email')$q$);
set local role authenticated;
select pg_temp.check('N번 저장함 = 2 (contexts via senses)',
  (select count(*) from contexts x join senses s on s.id = x.sense_id
    where s.expression_id = 'e0000000-0000-0000-0000-000000000001') = 2);
select pg_temp.expect_fail('app cannot insert captures (v3)',
  $q$insert into captures (lang, source, raw_text) values ('es','in_app_text','hola')$q$);

select pg_temp.expect_fail('client cannot insert profiles', $q$insert into profiles (id) values (auth.uid())$q$);
update profiles set level = 'B1', target_lang = 'es' where id = auth.uid();
select pg_temp.check('profile update own', (select target_lang from profiles where id = auth.uid()) = 'es');
select pg_temp.expect_fail('bad level', $q$update profiles set level = 'Z9' where id = auth.uid()$q$);
insert into events (name, props) values ('share_sent', '{"chars": 24}');
select pg_temp.expect_fail('events are append-only', $q$update events set name = 'x'$q$);
select pg_temp.expect_fail('insert with another user_id',
  $q$insert into captures (user_id, lang, source) values ('bbbbbbbb-0000-0000-0000-000000000002','es','ask')$q$);
select pg_temp.expect_fail('storage: the app uploads only through /capture',
  $q$insert into storage.objects (bucket_id, name) values ('captures', 'aaaaaaaa-0000-0000-0000-000000000001/c0000000-0000-0000-0000-000000000001.jpg')$q$);
set local role service_role;
insert into storage.objects (bucket_id, name)
  values ('captures', 'aaaaaaaa-0000-0000-0000-000000000001/c0000000-0000-0000-0000-000000000001.jpg');
set local role authenticated;
select pg_temp.expect_fail('storage: other user folder',
  $q$insert into storage.objects (bucket_id, name) values ('captures', 'bbbbbbbb-0000-0000-0000-000000000002/x.jpg')$q$);

-- soft delete 후 같은 표현 다시 저장 (soft delete는 앱이 직접, 저장은 서버)
update expressions set deleted_at = now() where id = 'e0000000-0000-0000-0000-000000000002';
select pg_temp.expect_fail('app cannot update other expression columns (v3)', $q$update expressions set text = 'x'$q$);
set local role service_role;
insert into expressions (lang, text) values ('es', 'Papa');
set local role authenticated;
select pg_temp.check('re-save after soft delete', (select count(*) from expressions where norm_key = 'papa') = 2);

-- ---------------- user B ----------------
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.check('B sees none of A''s rows',
  (select count(*) from captures) + (select count(*) from candidates) + (select count(*) from expressions)
  + (select count(*) from senses) + (select count(*) from contexts) + (select count(*) from cards)
  + (select count(*) from quiz_items) + (select count(*) from review_logs) + (select count(*) from events)
  + (select count(*) from capture_tokens) + (select count(*) from storage.objects where bucket_id = 'captures') = 0);
select pg_temp.check('B sees only own profile', (select count(*) from profiles) = 1);
select pg_temp.expect_fail('B cannot attach sense to A''s expression',
  $q$insert into senses (expression_id, meaning) values ('e0000000-0000-0000-0000-000000000001', 'x')$q$);
select pg_temp.expect_fail('B cannot attach card to A''s sense',
  $q$insert into cards (sense_id) values ('50000000-0000-0000-0000-000000000001')$q$);
select pg_temp.expect_fail('B cannot update cards (v2: no write grant)', $q$update cards set reps = 99$q$);
update senses set meaning = 'hack' where id = '50000000-0000-0000-0000-000000000001';
set local role service_role;
insert into expressions (lang, text) values ('es', 'papá');
set local role authenticated;

-- ---------------- anon ----------------
reset role;
set local role anon;
select pg_temp.expect_fail('anon cannot read captures', $q$select * from public.captures$q$);
select pg_temp.expect_fail('anon cannot create token', $q$select public.create_capture_token()$q$);

-- ---------------- cascade / set null ----------------
reset role;
select pg_temp.check('B update did not touch A''s card', (select reps from cards where id = 'ca000000-0000-0000-0000-000000000001') = 0);
select pg_temp.check('B update did not touch A''s sense (RLS)', (select meaning from senses where id = '50000000-0000-0000-0000-000000000001') = '아빠');
delete from captures where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.check('capture delete: candidates gone, context kept with capture_id null',
  (select count(*) from candidates where capture_id = 'c0000000-0000-0000-0000-000000000001') = 0
  and (select capture_id is null from contexts where id = 'c1000000-0000-0000-0000-000000000001'));
delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.check('user delete cascades everything',
  (select count(*) from expressions where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from review_logs where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 0);

\echo 'schema_v1: all checks passed'
rollback;
