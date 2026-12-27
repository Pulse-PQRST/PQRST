-- 마이그레이션 v3 테스트 — 실패하면 psql이 0이 아닌 코드로 끝난다. 전부 rollback.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/db/v3.sql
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

grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- ---------------- 구조: FK는 한 칸, FK 대상용 unique 없음 ----------------
select pg_temp.check('no multi-column FK left in public',
  not exists (select 1 from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace
                and array_length(conkey, 1) > 1));
select pg_temp.check('no unique (id, user_id) left',
  not exists (select 1 from pg_constraint c where c.contype = 'u' and c.connamespace = 'public'::regnamespace
                and array_length(c.conkey, 1) > 1));
select pg_temp.check('contexts.expression_id dropped · senses.article dropped · candidates.article/cefr_level dropped',
  not exists (select 1 from information_schema.columns where table_schema = 'public' and (
    (table_name = 'contexts' and column_name = 'expression_id') or
    (table_name = 'senses' and column_name = 'article') or
    (table_name = 'candidates' and column_name in ('article', 'cefr_level')))));
select pg_temp.check('single FKs for PostgREST embeds (senses→expressions, contexts→senses, cards→senses)',
  (select count(*) from pg_constraint where contype = 'f' and conname in
     ('senses_expression_id_fkey', 'contexts_sense_id_fkey', 'contexts_capture_id_fkey', 'cards_sense_id_fkey',
      'quiz_items_sense_id_fkey', 'quiz_items_context_id_fkey', 'candidates_capture_id_fkey',
      'review_logs_card_id_fkey', 'review_logs_quiz_item_id_fkey', 'review_logs_session_id_fkey')) = 10);

-- ---------------- NFKC ----------------
select pg_temp.check('normalize_expression: full-width = half-width (NFKC)',
  public.normalize_expression('ＡＢＣ　ｄｅ') = 'abc de' and public.normalize_expression('ｶﾀｶﾅ') = 'カタカナ');
select pg_temp.check('normalize_expression: accents kept (D3)',
  public.normalize_expression('papá') <> public.normalize_expression('papa'));

insert into auth.users (id) values
  ('aaaaaaaa-0000-0000-0000-000000000001'),
  ('bbbbbbbb-0000-0000-0000-000000000002');
update public.profiles set target_lang = 'es', level = 'B1';

set local role service_role;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
insert into public.expressions (id, user_id, lang, text) values
  ('e0000000-0000-0000-0000-00000000000a', 'aaaaaaaa-0000-0000-0000-000000000001', 'ja', 'ＴＶ');
select pg_temp.expect_fail('dup norm_key across full/half width',
  $q$insert into public.expressions (user_id, lang, text) values ('aaaaaaaa-0000-0000-0000-000000000001', 'ja', 'tv')$q$);
reset role;

-- ---------------- apply_confirm: grammar·reading·tip·kind·번역·잘린 문장 ----------------
insert into public.captures (id, user_id, lang, source, raw_text, status) values
  ('c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'share_image', null, 'done'),
  ('c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'es', 'share_text',
   'Ella jugó un papel importante.', 'done');
insert into public.candidates (id, capture_id, user_id, position, expression, kind, senses, context_translation, context_truncated)
values
  ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 0,
   'capital', 'word', '[{"meaning":"수도","cefr":"A2","grammar":{"gender":"f","article":"la"},"in_context":true}]',
   '그 나라의 수도는…', true),
  ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 0,
   'papel', 'word', '[{"meaning":"역할","cefr":"B1","grammar":{"gender":"m","article":"el"},"tip":"jugar un papel = 역할을 하다","in_context":true}]',
   '그녀는 중요한 역할을 했다.', false);

set local role service_role;
-- 잘린 문장(스크린샷): 문장·번역은 저장, 저장 문맥 문제는 안 만듦
select public.apply_confirm('aaaaaaaa-0000-0000-0000-000000000001', $j${
  "capture_id": "c0000000-0000-0000-0000-000000000001", "lang": "es", "source": "share_image", "source_app": null,
  "mark_reviewed": true, "discard_others": true,
  "items": [{
    "candidate_id": "d0000000-0000-0000-0000-000000000001", "expression": "capital", "base_form": null, "kind": "word",
    "sentence": "…la capital del país es", "translation": "그 나라의 수도는…", "is_truncated": true,
    "edited": false, "manual": false,
    "senses": [{ "matched_sense_id": null, "meaning": "수도", "in_context": true, "pos": "noun", "cefr_level": "A2",
                 "grammar": {"gender": "f", "article": "la"}, "reading": null, "tip": null, "resave": null,
                 "quiz_items": [
      {"type":"flashcard","prompt":{"front":"la capital","back":"수도"},"accepted_answers":[],"uses_context":false},
      {"type":"cloze_saved","prompt":{"sentence":"…la ___ del país es"},"accepted_answers":["capital"],"uses_context":true}]}]
  }]
}$j$::jsonb) as r1 \gset
-- 일반 문장: 번역·tip·kind
select public.apply_confirm('aaaaaaaa-0000-0000-0000-000000000001', $j${
  "capture_id": "c0000000-0000-0000-0000-000000000002", "lang": "es", "source": "share_text", "source_app": "Safari",
  "mark_reviewed": true, "discard_others": true,
  "items": [{
    "candidate_id": "d0000000-0000-0000-0000-000000000002", "expression": "papel", "base_form": null, "kind": "word",
    "sentence": "Ella jugó un papel importante.", "translation": "그녀는 중요한 역할을 했다.", "is_truncated": false,
    "edited": false, "manual": false,
    "senses": [{ "matched_sense_id": null, "meaning": "역할", "in_context": true, "pos": "noun", "cefr_level": "B1",
                 "grammar": {"gender": "m", "article": "el"}, "reading": null, "tip": "jugar un papel = 역할을 하다",
                 "resave": null, "quiz_items": [
      {"type":"flashcard","prompt":{"front":"el papel","back":"역할"},"accepted_answers":[],"uses_context":false},
      {"type":"cloze_saved","prompt":{"sentence":"Ella jugó un ___ importante."},"accepted_answers":["papel"],"uses_context":true}]}]
  }]
}$j$::jsonb) as r2 \gset
reset role;

select pg_temp.check('truncated: sentence + translation saved, flagged',
  (select ctx.sentence is not null and ctx.translation = '그 나라의 수도는…' and ctx.is_truncated
     from public.contexts ctx join public.senses s on s.id = ctx.sense_id where s.meaning = '수도'));
select pg_temp.check('truncated: no saved-context quiz, flashcard only',
  (select array_agg(q.type order by q.type) from public.quiz_items q join public.senses s on s.id = q.sense_id
    where s.meaning = '수도') = array['flashcard']);
select pg_temp.check('sense grammar · cefr · tip stored',
  (select grammar = '{"gender":"m","article":"el"}'::jsonb and cefr_level = 'B1' and tip like 'jugar%' and reading is null
     from public.senses where meaning = '역할'));
select pg_temp.check('expression kind stored',
  (select kind from public.expressions where text = 'papel') = 'word');
select pg_temp.check('normal sentence: saved-context quiz made, translation stored',
  (select count(*) from public.quiz_items q join public.senses s on s.id = q.sense_id
    where s.meaning = '역할' and q.type = 'cloze_saved' and q.context_id is not null) = 1
  and (select translation from public.contexts where sentence = 'Ella jugó un papel importante.') = '그녀는 중요한 역할을 했다.');

-- 잘못된 값은 무시: cefr 이상값 → null, grammar 배열 → {}, kind 이상값 → null
insert into public.captures (id, user_id, lang, source, raw_text, status) values
  ('c0000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'zh', 'in_app_text', '我们走吧。', 'done');
set local role service_role;
select public.apply_confirm('aaaaaaaa-0000-0000-0000-000000000001', $j${
  "capture_id": "c0000000-0000-0000-0000-000000000003", "lang": "zh", "source": "in_app_text", "source_app": null,
  "mark_reviewed": false, "discard_others": false,
  "items": [{ "candidate_id": null, "expression": "走", "base_form": null, "kind": "verb?", "sentence": "我们走吧。",
    "edited": false, "manual": true,
    "senses": [{ "matched_sense_id": null, "meaning": "가다", "in_context": true, "cefr_level": "HSK1",
                 "grammar": ["x"], "reading": "zǒu", "resave": null, "quiz_items": [] }] }]
}$j$::jsonb);
reset role;
select pg_temp.check('bad cefr/grammar/kind ignored, reading kept',
  (select s.cefr_level is null and s.grammar = '{}'::jsonb and s.reading = 'zǒu' and e.kind is null and s.created_by = 'user'
     from public.senses s join public.expressions e on e.id = s.expression_id where e.text = '走'));

-- ---------------- 앱(authenticated): 읽기는 RLS, 쓰기는 칸 단위만 ----------------
set local role authenticated;
select pg_temp.act_as('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.expect_fail('app cannot insert expressions',
  $q$insert into public.expressions (lang, text) values ('es', 'hola')$q$);
select pg_temp.expect_fail('app cannot insert senses',
  $q$insert into public.senses (expression_id, meaning) select id, 'x' from public.expressions limit 1$q$);
select pg_temp.expect_fail('app cannot insert contexts',
  $q$insert into public.contexts (sense_id, source) select id, 'manual' from public.senses limit 1$q$);
select pg_temp.expect_fail('app cannot insert quiz_items',
  $q$insert into public.quiz_items (sense_id, type) select id, 'flashcard' from public.senses limit 1$q$);
select pg_temp.expect_fail('app cannot insert candidates',
  $q$insert into public.candidates (capture_id, expression) values ('c0000000-0000-0000-0000-000000000002', 'x')$q$);
select pg_temp.expect_fail('app cannot update senses.cefr_level', $q$update public.senses set cefr_level = 'C2'$q$);
select pg_temp.expect_fail('app cannot update captures.status', $q$update public.captures set status = 'done'$q$);
select pg_temp.expect_fail('app cannot update quiz_sessions', $q$update public.quiz_sessions set seen_count = 99$q$);
select pg_temp.expect_fail('app cannot delete contexts', $q$delete from public.contexts$q$);
update public.senses set meaning = '역할, 배역' where meaning = '역할';
update public.captures set reviewed_at = now(), dismissed_at = now() where id = 'c0000000-0000-0000-0000-000000000003';
update public.expressions set deleted_at = now() where text = '走';
select pg_temp.check('app can update allowed columns (senses.meaning · captures.reviewed_at/dismissed_at · expressions.deleted_at)',
  (select count(*) from public.senses where meaning = '역할, 배역') = 1
  and (select dismissed_at is not null from public.captures where id = 'c0000000-0000-0000-0000-000000000003')
  and (select deleted_at is not null from public.expressions where text = '走'));
select pg_temp.check('embed shape the app uses: expressions → senses → contexts',
  (select count(*) from public.expressions e join public.senses s on s.expression_id = e.id
     join public.contexts x on x.sense_id = s.id where e.text = 'papel') = 1);

-- add_sense: 예문이 있으면 문맥 1행 + 플래시카드 힌트 (9-4, 앱의 contexts insert를 옮김)
select public.add_sense((select id from public.expressions where text = 'papel'), '종이', '  Necesito papel.  ') as s_ex \gset
select pg_temp.check('add_sense with example: context(manual) + hint',
  (select sentence = 'Necesito papel.' and source = 'manual' from public.contexts where sense_id = :'s_ex')
  and (select prompt ->> 'hint' from public.quiz_items where sense_id = :'s_ex' and type = 'flashcard') = 'Necesito papel.');
select public.add_sense((select id from public.expressions where text = 'papel'), '서류') as s_noex \gset
select pg_temp.check('add_sense without example: no context',
  (select count(*) from public.contexts where sense_id = :'s_noex') = 0);

-- today_quiz: grammar·reading·tip·번역, article은 grammar.article로
reset role;
update public.cards set due = now() - interval '1 minute';
set local role authenticated;
select public.today_quiz(50) as tq \gset
select pg_temp.check('today_quiz: grammar · article(from grammar) · tip · context_translation',
  exists (select 1 from jsonb_array_elements(:'tq'::jsonb) x
           where x ->> 'meaning' = '역할, 배역' and x -> 'grammar' ->> 'gender' = 'm' and x ->> 'article' = 'el'
             and x ->> 'tip' like 'jugar%' and x ->> 'context_translation' = '그녀는 중요한 역할을 했다.'));

-- complete_quiz_session: definer (quiz_sessions update 회수 뒤에도 동작)
-- v4: 기한 카드가 남지 않게 해서 오늘 목표 달성으로 (목표 규칙은 v4.sql)
reset role;
update public.cards set due = now() + interval '1 day';
set local role authenticated;
insert into public.quiz_sessions (id, local_date) values ('5e550000-0000-0000-0000-000000000001', date '2026-12-13');
-- 그날 한 문제는 풀어야 달성 (20261218140000_streak_needs_solve)
reset role;
insert into public.review_logs (card_id, user_id, session_id, rating, judged_by)
select id, 'aaaaaaaa-0000-0000-0000-000000000001', '5e550000-0000-0000-0000-000000000001', 3, 'self'
  from public.cards where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' limit 1;
set local role authenticated;
select public.complete_quiz_session('5e550000-0000-0000-0000-000000000001') as done1 \gset
select pg_temp.check('complete_quiz_session works for the owner + returns level evaluation',
  (:'done1'::jsonb ->> 'streak_days')::int = 1 and :'done1'::jsonb -> 'level' ->> 'reason' = 'not_auto');

-- 적응형 레벨이 켜진 언어: 세션 완료가 evaluate_level을 부름 (채점 20개 미만 → not_enough_data)
update public.user_languages set level_auto = true where lang = 'es';
insert into public.quiz_sessions (id, local_date) values ('5e550000-0000-0000-0000-000000000002', date '2026-12-13');
select pg_temp.check('complete_quiz_session runs evaluate_level for the current language',
  public.complete_quiz_session('5e550000-0000-0000-0000-000000000002') -> 'level' ->> 'reason' = 'not_enough_data');

-- 다른 사용자
select pg_temp.act_as('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.expect_fail('B cannot complete A''s session',
  $q$select public.complete_quiz_session('5e550000-0000-0000-0000-000000000001')$q$);
select pg_temp.expect_fail('B cannot add_sense to A''s expression',
  format($q$select public.add_sense(%L, 'x', 'y')$q$, (select id from public.expressions limit 1)));
select pg_temp.check('B sees none of A''s senses/contexts', (select count(*) from public.senses) + (select count(*) from public.contexts) = 0);
update public.senses set meaning = 'hack';
reset role;
select pg_temp.check('B update touched nothing', (select count(*) from public.senses where meaning = 'hack') = 0);

-- ---------------- cascade · set null (한 칸 FK로 바꾼 뒤에도 같은 동작) ----------------
select id as ctx_id from public.contexts where sentence = 'Ella jugó un papel importante.' \gset
select id as papel_sense from public.senses where meaning = '역할, 배역' \gset
delete from public.contexts where id = :'ctx_id';
select pg_temp.check('context delete: its quiz_items keep context_id null… (FK set null)',
  (select count(*) from public.quiz_items where sense_id = :'papel_sense' and type = 'cloze_saved' and context_id is null) = 1);
delete from public.captures where id = 'c0000000-0000-0000-0000-000000000001';
select pg_temp.check('capture delete: candidates gone, contexts.capture_id null',
  (select count(*) from public.candidates where capture_id = 'c0000000-0000-0000-0000-000000000001') = 0
  and (select capture_id is null from public.contexts x join public.senses s on s.id = x.sense_id where s.meaning = '수도'));
delete from public.quiz_sessions where id in ('5e550000-0000-0000-0000-000000000001', '5e550000-0000-0000-0000-000000000002');
delete from public.senses where id = :'papel_sense';
select pg_temp.check('sense delete cascades: cards · quiz_items · contexts',
  (select count(*) from public.cards where sense_id = :'papel_sense')
  + (select count(*) from public.quiz_items where sense_id = :'papel_sense')
  + (select count(*) from public.contexts where sense_id = :'papel_sense') = 0);
delete from public.expressions where text = 'papel';
select pg_temp.check('expression delete cascades to senses',
  (select count(*) from public.senses s where s.meaning in ('종이', '서류')) = 0);
delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select pg_temp.check('user delete cascades everything',
  (select count(*) from public.expressions where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from public.contexts where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from public.captures where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 0);

-- ---------------- LLM 비용: 가격표로 cost_usd 자동 · 하루 상한 ----------------
set local role service_role;
insert into public.llm_calls (fn, model, input_tokens, output_tokens, cache_read_tokens, ok)
  values ('analyze', 'claude-haiku-5-5', 2000, 1000, 1000, true);
select pg_temp.check('cost from llm_prices: 2000×0.10 + 1000×0.50 + 1000×0.01 per 1M = 0.00071',
  (select cost_usd from public.llm_calls order by id desc limit 1) = 0.00071);
insert into public.llm_calls (fn, model, input_tokens, output_tokens, ok)
  values ('analyze', 'claude-haiku-5-5', 150000, 1000, true);
select pg_temp.check('long prompt (> 100k) uses long_* prices: 150000×0.50 + 1000×2.50 per 1M = 0.0775',
  (select cost_usd from public.llm_calls order by id desc limit 1) = 0.0775);
insert into public.llm_calls (fn, model, input_tokens, output_tokens, ok, error_code)
  values ('grade', 'unknown-model', 100, 100, false, 'http_500');
select pg_temp.check('unknown model → priced as the most expensive one (v21), failed call still recorded',
  (select cost_usd = 0.00006 and not ok from public.llm_calls order by id desc limit 1));
select pg_temp.check('llm_budget_status: today spent and budget 1.0',
  (select (s ->> 'spent_usd')::numeric >= 0.07821 and (s ->> 'budget_usd')::numeric = 1.0
     from (select public.llm_budget_status() as s) x));
update public.app_settings set value = '0' where key = 'llm_daily_budget_usd';
select pg_temp.check('llm_budget_status: budget 0 → spent ≥ budget',
  (select (s ->> 'spent_usd')::numeric >= (s ->> 'budget_usd')::numeric from (select public.llm_budget_status() as s) x));
reset role;
set local role authenticated;
select pg_temp.expect_fail('app cannot call llm_budget_status', $q$select public.llm_budget_status()$q$);
reset role;

\echo 'v3: all checks passed'
rollback;
