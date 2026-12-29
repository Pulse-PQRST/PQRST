-- 새 계정의 기본값. 이미 있는 계정의 설정은 그대로 둔다
--   하루 알림 횟수 2 → 3, 하루 문제 개수 20 → 15 (둘 다 온보딩에서 고친다). 앱의 DAILY_DEFAULT·QUIZ_DEFAULT와 같게
alter table public.profiles
  alter column notification_settings set default
    '{"enabled": true, "skipped": false, "daily_count": 3, "quiet": ["23:00", "08:00"], "streak_nudge": true}'::jsonb,
  alter column quiz_size set default 15;
