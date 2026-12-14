-- evaluate_level에서 임시 테이블(pg_temp._graded)을 뺌 — 동작은 v2와 같음
--   이유: `supabase db lint`(plpgsql_check)가 함수 안에서 만드는 임시 테이블을 없는 테이블로 봐서
--   CI supabase 잡이 12/13 오후부터 실패 → 뒤의 DB 테스트·스모크가 CI에서 안 돎 (plan §0)
--   바꾼 것: 채점 기록을 한 번의 CTE 집계로 셈 (전체 수·변경 뒤 수·최근 window개 정답률·현재 레벨 이상 카드).
--   최근 window개 순서는 created_at desc, 같은 시각이면 id desc (v2는 같은 시각끼리 순서가 정해지지 않았음)
--   그대로인 것: 인자·반환 모양, 판단 수치(app_settings.adaptive_level), 권한(service_role만)

create or replace function public.evaluate_level(p_user_id uuid, p_lang text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_levels   constant text[] := array['A1','A2','B1','B2','C1','C2'];
  v_cfg      jsonb;
  v_ul       public.user_languages;
  v_cur      integer;
  v_min      integer;
  v_max      integer;
  v_window   integer;
  v_total    integer;
  v_since    integer;
  v_n        integer;
  v_acc      numeric;
  v_hard_n   integer;
  v_hard_acc numeric;
  v_easy     numeric;
  v_to       integer;
  v_reason   text;
begin
  select value into v_cfg from public.app_settings where key = 'adaptive_level';
  v_cfg := coalesce(v_cfg, '{}'::jsonb);

  select * into v_ul from public.user_languages where user_id = p_user_id and lang = p_lang;
  if v_ul.user_id is null or not v_ul.level_auto then
    return jsonb_build_object('changed', false, 'reason', 'not_auto');
  end if;

  v_cur    := array_position(c_levels, v_ul.level);
  v_min    := array_position(c_levels, coalesce(v_cfg ->> 'min_level', 'A1'));
  v_max    := array_position(c_levels, coalesce(v_cfg ->> 'max_level', 'B2'));
  v_window := coalesce((v_cfg ->> 'window')::integer, 30);

  -- 이 언어의 채점 기록 (플래시카드 자가 평가·재저장 제외) — 한 번에 집계
  with graded as (
    select rl.created_at, rl.is_correct, array_position(c_levels, s.cefr_level) as cefr,
           row_number() over (order by rl.created_at desc, rl.id desc) as rn
      from public.review_logs rl
      join public.cards c       on c.id = rl.card_id and c.user_id = rl.user_id
      join public.senses s      on s.id = c.sense_id
      join public.expressions e on e.id = s.expression_id
     where rl.user_id = p_user_id and e.lang = p_lang
       and rl.judged_by in ('rule', 'llm') and rl.is_correct is not null
  )
  select count(*),
         count(*) filter (where v_ul.level_changed_at is not null and created_at > v_ul.level_changed_at),
         count(*) filter (where rn <= v_window),
         avg(is_correct::int) filter (where rn <= v_window),
         count(*) filter (where rn <= v_window and cefr >= v_cur),
         avg(is_correct::int) filter (where rn <= v_window and cefr >= v_cur)
    into v_total, v_since, v_n, v_acc, v_hard_n, v_hard_acc
    from graded;

  if v_total < coalesce((v_cfg ->> 'min_graded')::integer, 20) then
    return jsonb_build_object('changed', false, 'reason', 'not_enough_data', 'graded', v_total);
  end if;

  -- 쿨다운: 마지막 변경 뒤 N일 + 새 채점 N개
  if v_ul.level_changed_at is not null then
    if now() - v_ul.level_changed_at < make_interval(days => coalesce((v_cfg ->> 'cooldown_days')::integer, 7))
       or v_since < coalesce((v_cfg ->> 'cooldown_graded')::integer, 20) then
      return jsonb_build_object('changed', false, 'reason', 'cooldown', 'graded_since', v_since);
    end if;
  end if;

  -- 최근 확정한 후보 중 '쉬운 단어'를 펼쳐 저장한 비율 (이 언어)
  select avg(k.is_easy::int) into v_easy
    from (select k.is_easy from public.candidates k
            join public.captures cp on cp.id = k.capture_id and cp.user_id = k.user_id
           where k.user_id = p_user_id and cp.lang = p_lang and k.state = 'saved'
           order by k.updated_at desc
           limit coalesce((v_cfg ->> 'easy_window')::integer, 20)) k;

  if v_acc >= coalesce((v_cfg ->> 'up_accuracy')::numeric, 0.85)
     and v_hard_n >= coalesce((v_cfg ->> 'up_hard_min')::integer, 10)
     and v_hard_acc >= coalesce((v_cfg ->> 'up_hard_accuracy')::numeric, 0.75)
     and v_cur < v_max then
    v_to := v_cur + 1; v_reason := 'up';
  elsif v_cur > v_min and (
          v_acc < coalesce((v_cfg ->> 'down_accuracy')::numeric, 0.50)
          or (v_acc < coalesce((v_cfg ->> 'down_soft_accuracy')::numeric, 0.70)
              and coalesce(v_easy, 0) >= coalesce((v_cfg ->> 'down_easy_ratio')::numeric, 0.30))) then
    v_to := v_cur - 1; v_reason := 'down';
  else
    return jsonb_build_object('changed', false, 'reason', 'stay', 'accuracy', round(v_acc, 3), 'graded', v_n);
  end if;

  update public.user_languages set level = c_levels[v_to], level_changed_at = now()
   where user_id = p_user_id and lang = p_lang;
  insert into public.events (user_id, name, props)
  values (p_user_id, 'level_changed', jsonb_build_object(
    'lang', p_lang, 'from', v_ul.level, 'to', c_levels[v_to], 'reason', 'auto', 'direction', v_reason,
    'accuracy', round(v_acc, 3)));

  return jsonb_build_object('changed', true, 'reason', v_reason, 'from', v_ul.level, 'to', c_levels[v_to],
                            'accuracy', round(v_acc, 3), 'graded', v_n);
end;
$$;
revoke execute on function public.evaluate_level(uuid, text) from public, anon, authenticated;
grant execute on function public.evaluate_level(uuid, text) to service_role;
