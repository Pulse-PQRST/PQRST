-- 품질 개선용 열람 동의 (선택)
--   팀이 글과 사진을 보고 추출·채점 품질을 높이는 데 동의한 시각. null이면 동의하지 않은 것이다
--   앱이 자기 행에 쓰고, 설정에서 끄면 null로 되돌린다. 동의하지 않아도 앱은 똑같이 동작한다
--   동의하지 않은 사람의 글은 오류와 문의를 확인할 때만 본다
--   이미 동의한 계정(팀원뿐)의 privacy_consent_at, ai_consent_at은 그대로 둔다
-- 문서: docs/schema.md
alter table public.profiles add column quality_consent_at timestamptz;
grant update (quality_consent_at) on public.profiles to authenticated;
