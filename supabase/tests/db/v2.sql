-- 마이그레이션 v2 테스트 — 실패하면 psql이 0이 아닌 코드로 끝난다. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v2.sql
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

-- 채점 기록 n개 (정답 k개)를 cefr 난이도 뜻에 만든다 — service_role로 호출
create function pg_temp.graded(uid uuid, lang text, cefr text, n integer, k integer, at timestamptz default now())
returns void language plpgsql as $$
declare i integer; v_e uuid; v_s uuid; v_c uuid;
begin
  for i in 1..n loop
    insert into public.expressions (user_id, lang, text) values (uid, lang, 'w' || cefr || i || '_' || gen_random_uuid())
      returning id into v_e;
    insert into public.senses (expression_id, user_id, meaning, cefr_level) values (v_e, uid, 'm', cefr) returning id into v_s;
    insert into public.cards (sense_id, user_id) values (v_s, uid) returning id into v_c;
    insert into public.review_logs (user_id, card_id, rating, is_correct, judged_by, created_at)
      values (uid, v_c, case when i <= k then 3 else 1 end, i <= k, 'rule', at - make_interval(secs => i));
  end loop;
end $$;

grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'),
  ('bbbbbbbb-0000-0000-0000-000000000002');
update public.profiles set target_lang = 'en', level = 'B1';

-- ---------------- 기본값 ----------------
-- v4에서 기본값이 다시 바뀜 (daily_count·quiet 23–08·streak_nudge) — 자세한 검사는 v4.sql
select pg_temp.check('notification_settings: default is an object with enabled',
  (select jsonb_typeof(notification_settings) = 'object' and (notification_settings ->> 'enabled')::boolean
     from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));
select pg_temp.check('profiles: quiz_size 20 · hide_easy true by default',
  (select quiz_size = 20 and hide_easy from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'));

-- ---------------- 앱(authenticated) ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');

select pg_temp.check('sync: profile language already has a row', (select level from public.user_languages where lang = 'en') = 'B1');
insert into public.user_languages (lang, level, position) values ('es', 'A1', 1);
update public.user_languages set position = 0 where lang = 'es';
select pg_temp.check('user_languages: own rows', (select count(*) from public.user_languages) = 2);
select pg_temp.expect_fail('user_languages: bad level', $q$insert into public.user_languages (lang, level) values ('ja', 'Z1')$q$);
select pg_temp.expect_fail('user_languages: bad lang', $q$insert into public.user_languages (lang) values ('english')$q$);
select pg_temp.expect_fail('user_languages: duplicate lang', $q$insert into public.user_languages (lang) values ('en')$q$);
select pg_temp.expect_fail('user_languages: other user_id',
  $q$insert into public.user_languages (user_id, lang) values ('bbbbbbbb-0000-0000-0000-000000000002', 'ja')$q$);

update public.profiles set quiz_size = 25, hide_easy = false where id = auth.uid();
select pg_temp.check('profiles: quiz_size 25', (select quiz_size from public.profiles where id = auth.uid()) = 25);
select pg_temp.expect_fail('profiles: quiz_size 12 (not step 5)', $q$update public.profiles set quiz_size = 12 where id = auth.uid()$q$);
select pg_temp.expect_fail('profiles: quiz_size 35', $q$update public.profiles set quiz_size = 35 where id = auth.uid()$q$);

-- 전환기 동기화: 지금 앱은 profiles.level·target_lang에 씀 → user_languages에 반영
update public.profiles set level = 'B2' where id = auth.uid();
select pg_temp.check('sync: profiles.level → current language row (manual, auto off)',
  (select level = 'B2' and not level_auto and level_changed_at is not null
     from public.user_languages where lang = 'en'));
update public.profiles set target_lang = 'ja' where id = auth.uid();
select pg_temp.check('sync: new target_lang creates its row', (select count(*) from public.user_languages where lang = 'ja') = 1);
update public.profiles set target_lang = 'es' where id = auth.uid();
select pg_temp.check('sync: switching language keeps that language''s level',
  (select level from public.user_languages where lang = 'es') = 'A1');

-- 쓰기 권한 회수 · 서버 전용 테이블
set local role service_role;   -- v3부터 표현·뜻은 서버가 씀
insert into public.expressions (id, lang, text) values ('e0000000-0000-0000-0000-000000000001', 'en', 'transparency');
insert into public.senses (id, expression_id, meaning) values ('50000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000001', '투명성');
set local role authenticated;
select pg_temp.expect_fail('app cannot insert cards', $q$insert into public.cards (sense_id) values ('50000000-0000-0000-0000-000000000001')$q$);
select pg_temp.expect_fail('app cannot update cards', $q$update public.cards set reps = 1$q$);
select pg_temp.expect_fail('app cannot insert review_logs',
  $q$insert into public.review_logs (card_id, rating, judged_by) values (gen_random_uuid(), 1, 'rule')$q$);
select pg_temp.check('app can still read cards', (select count(*) from public.cards) >= 0);
select pg_temp.expect_fail('app cannot read llm_calls', $q$select count(*) from public.llm_calls$q$);
select pg_temp.expect_fail('app cannot read app_settings', $q$select count(*) from public.app_settings$q$);
select pg_temp.expect_fail('app cannot read llm_prices', $q$select count(*) from public.llm_prices$q$);
select pg_temp.expect_fail('app cannot call evaluate_level',
  $q$select public.evaluate_level('aaaaaaaa-0000-0000-0000-000000000001', 'en')$q$);

-- add_sense (security definer): 뜻 + 카드 + 플래시카드
select public.add_sense('e0000000-0000-0000-0000-000000000001', '투명함 (물체가 비치는 성질)') as new_sense \gset
select pg_temp.check('add_sense: sense · card · flashcard',
  (select count(*) from public.cards where sense_id = :'new_sense') = 1
  and (select count(*) from public.quiz_items where sense_id = :'new_sense' and type = 'flashcard') = 1);

-- 다른 사용자
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.check('B sees none of A''s user_languages',
  (select count(*) from public.user_languages where user_id <> 'bbbbbbbb-0000-0000-0000-000000000002') = 0);
select pg_temp.expect_fail('B cannot add_sense to A''s expression',
  $q$select public.add_sense('e0000000-0000-0000-0000-000000000001', 'x')$q$);
reset role;

-- admin 스키마: service_role만
create view admin.v2_test as select 1 as one;
set local role authenticated;
select pg_temp.expect_fail('app cannot read admin schema', $q$select * from admin.v2_test$q$);
reset role;
set local role service_role;
select pg_temp.check('service_role reads admin schema', (select one from admin.v2_test) = 1);
select pg_temp.check('service_role reads app_settings', (select value::numeric from public.app_settings where key = 'llm_daily_budget_usd') = 1.0);
insert into public.llm_calls (user_id, fn, model, input_tokens, output_tokens, ok, cost_usd)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'define', 'claude-haiku-5-5', 1000, 200, true, 0.0002);
select pg_temp.expect_fail('llm_calls: unknown fn', $q$insert into public.llm_calls (fn, model, ok) values ('chat', 'x', true)$q$);
reset role;

-- ---------------- apply_confirm: 문맥에서 안 쓰인 뜻은 문장 없이 ----------------
insert into public.captures (id, user_id, lang, source, raw_text, status) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'en', 'share_text',
   'The report praised the transparency of the process.', 'done');
insert into public.candidates (id, capture_id, user_id, position, expression, senses, recommended) values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 0,
   'clarity', '[{"meaning":"명료함","in_context":true},{"meaning":"투명도(물리)","in_context":false}]', true);
set local role service_role;
select public.apply_confirm('aaaaaaaa-0000-0000-0000-000000000001', $j${
  "capture_id": "c0000000-0000-0000-0000-000000000001", "lang": "en", "source": "share_text", "source_app": null,
  "mark_reviewed": true, "discard_others": true,
  "items": [{
    "candidate_id": "d0000000-0000-0000-0000-000000000001", "expression": "clarity", "base_form": null,
    "sentence": "The report praised the clarity of the process.", "edited": false, "manual": false,
    "senses": [
      { "matched_sense_id": null, "meaning": "명료함", "in_context": true, "resave": null, "quiz_items": [
        {"type":"flashcard","prompt":{"front":"clarity","back":"명료함"},"accepted_answers":[],"uses_context":false},
        {"type":"cloze_saved","prompt":{"sentence":"The report praised the ___ of the process."},"accepted_answers":["clarity"],"uses_context":true}]},
      { "matched_sense_id": null, "meaning": "투명도(물리)", "in_context": false, "resave": null, "quiz_items": [
        {"type":"flashcard","prompt":{"front":"clarity","back":"투명도(물리)"},"accepted_answers":[],"uses_context":false},
        {"type":"cloze_saved","prompt":{"sentence":"The report praised the ___ of the process."},"accepted_answers":["clarity"],"uses_context":true}]}
    ]
  }]
}$j$::jsonb) as r1 \gset
reset role;
select pg_temp.check('#23: in-context sense keeps sentence',
  (select ctx.sentence is not null from public.contexts ctx join public.senses s on s.id = ctx.sense_id where s.meaning = '명료함'));
select pg_temp.check('#23: other sense has no sentence',
  (select ctx.sentence is null from public.contexts ctx join public.senses s on s.id = ctx.sense_id where s.meaning = '투명도(물리)'));
select pg_temp.check('#23: other sense gets no saved-context quiz',
  (select count(*) from public.quiz_items q join public.senses s on s.id = q.sense_id
    where s.meaning = '투명도(물리)' and q.type = 'cloze_saved') = 0
  and (select count(*) from public.quiz_items q join public.senses s on s.id = q.sense_id
    where s.meaning = '투명도(물리)' and q.type = 'flashcard') = 1);
select pg_temp.check('#23: in-context sense keeps its saved-context quiz',
  (select count(*) from public.quiz_items q join public.senses s on s.id = q.sense_id
    where s.meaning = '명료함' and q.type = 'cloze_saved' and q.context_id is not null) = 1);
select pg_temp.check('#23: N번 저장함 (by capture) = 1',
  (select count(distinct coalesce(ctx.capture_id, ctx.id)) from public.contexts ctx
     join public.senses s on s.id = ctx.sense_id join public.expressions e on e.id = s.expression_id
    where e.text = 'clarity') = 1);
select pg_temp.check('#23: missing in_context counts as in context (manual·resave)',
  (select (:'r1'::jsonb -> 'items' -> 0 ->> 'outcome') = 'new'));

-- ---------------- evaluate_level (적응형 레벨) ----------------
insert into public.user_languages (user_id, lang, level, level_auto) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 'en', 'B1', true),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'es', 'B1', true),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'ja', 'B1', false)
on conflict (user_id, lang) do update set level = excluded.level, level_auto = excluded.level_auto, level_changed_at = null;
set local role service_role;

-- 데이터 부족
select pg_temp.graded('bbbbbbbb-0000-0000-0000-000000000002', 'en', 'B2', 19, 19);
select pg_temp.check('level: 19 graded → not enough data',
  public.evaluate_level('bbbbbbbb-0000-0000-0000-000000000002', 'en') ->> 'reason' = 'not_enough_data');

-- 올림: 정답률 100%지만 현재 레벨 이상 카드가 10개 미만이면 그대로
select pg_temp.graded('bbbbbbbb-0000-0000-0000-000000000002', 'es', 'A2', 25, 25);
select pg_temp.graded('bbbbbbbb-0000-0000-0000-000000000002', 'es', 'B1', 5, 5, now() - interval '1 minute');
select pg_temp.check('level: 100% but only 5 cards at/above level → stay',
  public.evaluate_level('bbbbbbbb-0000-0000-0000-000000000002', 'es') ->> 'reason' = 'stay');

-- 올림: 20개 + 1개 → 최근 30개 중 B2 카드 20개, 정답률 ≥ 85%
select pg_temp.graded('bbbbbbbb-0000-0000-0000-000000000002', 'en', 'B2', 11, 9, now() + interval '1 minute');
select public.evaluate_level('bbbbbbbb-0000-0000-0000-000000000002', 'en') as up \gset
select pg_temp.check('level: ≥85% with hard cards → up B1→B2',
  (:'up'::jsonb ->> 'changed')::boolean and :'up'::jsonb ->> 'to' = 'B2'
  and (select level from public.user_languages where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and lang = 'en') = 'B2');
select pg_temp.check('level: level_changed event',
  (select count(*) from public.events where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and name = 'level_changed'
     and props ->> 'reason' = 'auto' and props ->> 'to' = 'B2') = 1);
select pg_temp.check('level: right after a change → cooldown',
  public.evaluate_level('bbbbbbbb-0000-0000-0000-000000000002', 'en') ->> 'reason' = 'cooldown');

-- 쿨다운이 지나도 상한(B2)이면 더 안 올라감
update public.user_languages set level_changed_at = now() - interval '8 days'
 where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and lang = 'en';
select pg_temp.graded('bbbbbbbb-0000-0000-0000-000000000002', 'en', 'B2', 30, 30, now() + interval '2 minutes');
select pg_temp.check('level: at max_level (B2) → stay',
  public.evaluate_level('bbbbbbbb-0000-0000-0000-000000000002', 'en') ->> 'reason' = 'stay');

-- 7일은 지났어도 새 채점이 20개 미만이면 쿨다운
update public.user_languages set level = 'B1', level_changed_at = now() - interval '8 days'
 where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and lang = 'en';
update public.review_logs rl set created_at = now() - interval '9 days'
  from public.cards c join public.senses s on s.id = c.sense_id join public.expressions e on e.id = s.expression_id
 where rl.card_id = c.id and e.lang = 'en' and rl.user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
select pg_temp.graded('bbbbbbbb-0000-0000-0000-000000000002', 'en', 'B2', 5, 5);
select pg_temp.check('level: 7 days passed but only 5 new graded → cooldown',
  public.evaluate_level('bbbbbbbb-0000-0000-0000-000000000002', 'en') ->> 'reason' = 'cooldown');

-- 내림: 정답률 < 50%
update public.user_languages set level_changed_at = null where user_id = 'bbbbbbbb-0000-0000-0000-000000000002' and lang = 'es';
select pg_temp.graded('bbbbbbbb-0000-0000-0000-000000000002', 'es', 'B1', 30, 12, now() + interval '3 minutes');
select pg_temp.check('level: < 50% → down B1→A2',
  public.evaluate_level('bbbbbbbb-0000-0000-0000-000000000002', 'es') ->> 'to' = 'A2');

-- 자동 아님
select pg_temp.graded('bbbbbbbb-0000-0000-0000-000000000002', 'ja', 'A1', 30, 30);
select pg_temp.check('level: level_auto=false → not_auto',
  public.evaluate_level('bbbbbbbb-0000-0000-0000-000000000002', 'ja') ->> 'reason' = 'not_auto');
reset role;

rollback;
