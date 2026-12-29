# feat/streak-reward-haptics — 연속학습 보상, 정답 체크, 햅틱

- [ ] (2026-12-29) [햅틱] 진동 세기가 iPhone에서도 알맞은지 — 기본값: iOS는 Light·Success·Soft, Android는 Virtual_Key·Confirm·Context_Click / 바꾸려면 `src/lib/haptics.ts` 한 곳만 고친다
- [ ] (2026-12-29) [햅틱] 앱 설정에 진동 끄기를 둘지 — 기본값: 두지 않음 / 기기 설정의 터치 진동을 끄면 같이 꺼진다
- [ ] (2026-12-29) [홈] 이미 오늘 목표를 채운 계정으로 새 폰에 로그인하면 보상이 한 번 더 나온다 — 기본값: 그대로 둠 / 보여 준 날을 기기에만 적어서다. 막으려면 DB에 적어야 한다
