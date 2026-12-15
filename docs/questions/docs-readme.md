# docs/readme — 루트 README 추가

- [ ] (2026-12-15) [배포·Android] EAS 빌드에 Supabase 공개값을 어떻게 넣을지 — 루트 `.gitignore`가 `.env`를 막아서 `eas build`에 `EXPO_PUBLIC_SUPABASE_*`가 안 들어감(APK는 아직 빌드해 본 적 없음). README에는 `eas env:create --environment preview`로 넣는 방법을 적음. `eas.json` `preview.env`에 직접 적는 방법도 있음(공개값이라 커밋 가능) / 안 하면 APK가 "서버에 연결하지 못했어요"로 멈춤
