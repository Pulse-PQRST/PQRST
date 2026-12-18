# fix/android-back-keyboard-streak — 공유 MainActivity 하나로 · Android 뒤로 버튼 · streak 0문제 · 키보드

- [ ] (2026-12-18) [F6 streak] 기한 카드가 없는 날의 '오늘 목표' — 기본값: 그날 한 문제 이상 풀면 달성(`solved > 0`). 추가 학습 문제도 센다. / 하루 문제 개수만큼 풀어야만 달성으로 하려면 `not v_due_left` 조건을 빼면 되지만, 복습할 카드가 적은 초반 사용자는 streak을 못 잇는다.
- [ ] (2026-12-18) [F9 9-4] iOS에서 편집 모달을 아래로 밀어 닫으면 여전히 확인 없이 버린다 — 기본값: Android 뒤로 버튼만 막았다(BackHandler). / iOS도 막으려면 `usePreventRemove`로 바꾸고 '저장'·'취소' 뒤 `router.back()`은 통과시켜야 한다.
