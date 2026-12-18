-- complete_quiz_session: 기한 카드가 없으면 목표 달성으로 치던 규칙에 '오늘 한 문제 이상 풂'을 더한다.
-- v4에서는 기한 카드가 없는 날 추가 학습에 들어가 '건너뛰기'만 눌러도(review_logs 0개)
-- not v_due_left라서 goal_met = true가 되고 streak이 늘었다. 그 밖의 동작은 v4 그대로다.
-- (머지된 v4 마이그레이션은 고치지 않고 함수만 다시 만든다)
create or replace function public.complete_quiz_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_s        public.quiz_sessions;
  v_p        public.profiles;
  v_streak   integer;
  v_first    boolean;
  v_level    jsonb;
  v_solved   integer;
  v_due_left boolean;
  v_goal_met boolean;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  update public.quiz_sessions set completed_at = coalesce(completed_at, now())
   where id = p_session_id and user_id = v_uid
  returning * into v_s;
  if v_s.id is null then
    raise exception 'session_not_found' using errcode = 'P0002';
  end if;
  select * into v_p from public.profiles where id = v_uid;

  select count(*) into v_solved
    from public.review_logs rl
    join public.quiz_sessions qs on qs.id = rl.session_id
   where qs.user_id = v_uid and qs.local_date = v_s.local_date;

  -- 오늘 이미 푼 카드(틀려서 몇 분 뒤 다시 기한이 된 학습 단계 카드 등)는 '남은 복습'으로 치지 않음
  select exists (
    select 1 from public.cards c
      join public.senses s on s.id = c.sense_id and s.deleted_at is null
      join public.expressions e on e.id = s.expression_id and e.deleted_at is null
     where c.user_id = v_uid and e.lang = v_p.target_lang and c.due <= now()
       and not exists (
         select 1 from public.review_logs rl
           join public.quiz_sessions qs on qs.id = rl.session_id
          where rl.card_id = c.id and qs.local_date = v_s.local_date)
  ) into v_due_left;

  -- 기한 카드가 없어도 오늘 한 문제는 풀어야 달성 (건너뛰기만 하고 끝낸 세션으로 streak이 늘지 않게)
  v_goal_met := v_solved >= coalesce(v_p.quiz_size, 20) or (not v_due_left and v_solved > 0);

  if v_goal_met then
    update public.profiles p set
      streak_days = case
        when p.last_study_date = v_s.local_date then p.streak_days
        when p.last_study_date = v_s.local_date - 1 then p.streak_days + 1
        else 1 end,
      last_study_date = greatest(coalesce(p.last_study_date, v_s.local_date), v_s.local_date)
    where p.id = v_uid
    returning streak_days into v_streak;
  else
    v_streak := v_p.streak_days;
  end if;

  v_first := not exists (
    select 1 from public.quiz_sessions
     where user_id = v_s.user_id and local_date = v_s.local_date and completed_at is not null and id <> v_s.id);

  insert into public.events (user_id, name, props)
  values (v_s.user_id, 'quiz_completed', jsonb_build_object(
    'session_id', v_s.id, 'local_date', v_s.local_date, 'seen', v_s.seen_count,
    'composed', v_s.composed_count, 'correct', v_s.correct_count, 'first_today', v_first,
    'solved_today', v_solved, 'goal', v_p.quiz_size, 'goal_met', v_goal_met));

  if v_p.target_lang is not null then
    v_level := public.evaluate_level(v_uid, v_p.target_lang);
  end if;

  return jsonb_build_object('seen_count', v_s.seen_count, 'composed_count', v_s.composed_count,
                            'correct_count', v_s.correct_count, 'streak_days', v_streak,
                            'solved_today', v_solved, 'goal', v_p.quiz_size, 'goal_met', v_goal_met,
                            'level', coalesce(v_level, jsonb_build_object('changed', false)));
end;
$$;
revoke execute on function public.complete_quiz_session(uuid) from public, anon;
grant execute on function public.complete_quiz_session(uuid) to authenticated;
