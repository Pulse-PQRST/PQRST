-- AI 전송 동의
--   저장한 글·사진·답을 외부 AI(Anthropic)로 보낸다고 알리고 동의를 받은 시각. null이면 앱이 동의 화면을 먼저 보인다
--   앱이 자기 행에 쓴다 (profiles_update_own). 보내는 정보나 받는 곳이 바뀌면 null로 되돌려 다시 받는다
-- 문서: docs/schema.md
alter table public.profiles add column ai_consent_at timestamptz;
