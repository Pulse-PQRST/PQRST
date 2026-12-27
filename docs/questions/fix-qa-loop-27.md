# fix/qa-loop-27 — QA 25회차 (PR #114)

- [ ] (2026-12-27) [지표 H1] Android에서 공유로 앱이 열린 것을 `app_opened`의 `from: share`로 셀지 — 기본값: 지금처럼 `direct`로 둔다. iPhone의 `share`는 공유 시트에서 '앱 열기'를 누른 것이고, Android는 공유할 때마다 앱이 뜨기 때문이다. / 그래서 Android의 직접 열기와 '전송 뒤 앱을 연 비율'은 실제보다 높게 나온다. 바꾸면 `useAndroidShare`가 받은 공유를 `AppOpenedTracker`에 알려 줘야 한다.
