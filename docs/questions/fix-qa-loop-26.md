# fix/qa-loop-26 — QA 24회차

- [ ] (2026-12-27) [F9 9-4] 편집 화면을 아래로 밀어 닫을 때 — 기본값: 바꾼 것이 있거나 저장하는 중이면 밀어도 닫히지 않는다. 나가려면 '취소'를 누르고, 그때 한 번 묻는다. / `fix-android-share-edit-cancel.md`와 `fix-android-back-keyboard-streak.md`에 적은 '밀어 닫기는 묻지 않고 버린다'를 바꾼 것이다. 밀었을 때도 확인 창을 띄우려면 `usePreventRemove`가 필요하다.
