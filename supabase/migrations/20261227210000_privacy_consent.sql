-- 개인정보 동의
--   1. 개인정보 수집·이용에 동의한 시각. 만 14세 이상이라고 확인한 시각이기도 하다 (같은 화면에서 둘 다 체크해야 넘어간다)
--      ai_consent_at처럼 앱이 자기 행에 쓰고, 수집하는 정보나 목적이 바뀌면 null로 되돌려 다시 받는다
--   2. AI 전송에 동의하지 않은 계정의 글을 외부 AI로 보내지 않는다. 모든 호출이 지나는 llm_reserve에서 막는다
--      전에는 앱만 막아서, 이미 발급된 공유 토큰이나 MCP로는 동의 없이도 보낼 수 있었다
-- 문서: docs/schema.md
alter table public.profiles add column privacy_consent_at timestamptz;
grant update (privacy_consent_at) on public.profiles to authenticated;

CREATE OR REPLACE FUNCTION public.llm_reserve(p_user_id uuid, p_model text, p_input_tokens integer, p_output_tokens integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_day    timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_live   timestamptz := now() - interval '5 minutes';
  v_total  numeric;
  v_user   numeric;
  v_amount numeric := 0;
  v_used   numeric;
  v_hold   uuid;
  p        public.llm_prices;
begin
  if p_user_id is not null
     and exists (select 1 from public.profiles where id = p_user_id and ai_consent_at is null) then
    return jsonb_build_object('hold', null, 'blocked', 'consent');
  end if;

  -- 동시에 온 요청을 한 줄로 세운다. 안 그러면 모두 같은 합계를 보고 통과한다
  perform pg_advisory_xact_lock(hashtext('public.llm_reserve'));
  delete from public.llm_holds where created_at < v_live;

  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end into v_total
    from public.app_settings where key = 'llm_daily_budget_usd';
  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end into v_user
    from public.app_settings where key = 'llm_user_daily_budget_usd';

  p := public.llm_price(p_model, (now() at time zone 'UTC')::date);
  if p.model is not null then
    v_amount := (greatest(coalesce(p_input_tokens, 0), 0)
                   * case when p.long_threshold is not null and p_input_tokens > p.long_threshold then coalesce(p.long_input, p.input) else p.input end
               + greatest(coalesce(p_output_tokens, 0), 0)
                   * case when p.long_threshold is not null and p_input_tokens > p.long_threshold then coalesce(p.long_output, p.output) else p.output end
                ) / 1000000.0;
  end if;

  if v_total is not null then
    select coalesce((select sum(cost_usd) from public.llm_calls where created_at >= v_day), 0)
         + coalesce((select sum(amount_usd) from public.llm_holds), 0) into v_used;
    if v_used >= v_total or v_used + v_amount > v_total then
      return jsonb_build_object('hold', null, 'blocked', 'total');
    end if;
  end if;

  if v_user is not null and p_user_id is not null and not public.llm_limit_exempt(p_user_id) then
    select coalesce((select sum(cost_usd) from public.llm_calls where user_id = p_user_id and created_at >= v_day), 0)
         + coalesce((select sum(amount_usd) from public.llm_holds where user_id = p_user_id), 0) into v_used;
    if v_used >= v_user or v_used + v_amount > v_user then
      return jsonb_build_object('hold', null, 'blocked', 'user');
    end if;
  end if;

  insert into public.llm_holds (user_id, amount_usd) values (p_user_id, v_amount) returning id into v_hold;
  return jsonb_build_object('hold', v_hold, 'blocked', null);
end;
$function$;
