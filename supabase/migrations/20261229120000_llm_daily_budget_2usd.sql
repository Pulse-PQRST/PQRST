-- 전체 하루 LLM 상한을 $1에서 $2로 올린다 (12/28 회의)
--   한 사람 상한이 $0.2라 $1이면 5명이 다 쓴 날 모두 막힌다. 한 사람 상한은 그대로 둔다
update public.app_settings set value = '2.0' where key = 'llm_daily_budget_usd';
