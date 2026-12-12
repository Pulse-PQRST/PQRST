# apps/mobile — PQRST 앱 (Expo SDK 58, Expo Router)

## 처음 한 번
```bash
cd apps/mobile
npm install
cp .env.example .env          # 로컬 Supabase 값 채우기 (아래)
```

## 로컬 Supabase에 붙여서 실행 (iOS 시뮬레이터)
```bash
# 레포 루트에서
supabase start                 # 마이그레이션 자동 적용
supabase status                # API URL, Publishable key → apps/mobile/.env
supabase functions serve       # /capture 등 (다른 터미널)

# apps/mobile에서 — APP_VARIANT는 사람마다 다르게 (무료 Personal Team 번들 ID 충돌 방지)
APP_VARIANT=hyeonu npx expo run:ios
```
홈 화면 아래 "개발용 연결 확인"에 `사용자 xxxxxxxx… (익명)`과 `학습 언어 미설정 · 레벨 A1`이 보이면 익명 로그인 → profiles 트리거 → RLS 조회까지 동작하는 것.

## 확인 명령
```bash
npx tsc --noEmit
npx expo lint
npm run gen:types              # supabase start 상태에서 DB 타입 생성 → src/lib/database.types.ts
```

Expo Go는 쓰지 않는다 (공유 확장 불가). `ios/`·`android/`는 생성물이라 커밋하지 않는다.

## 공유 확장 (F1 텍스트 · F2 스크린샷) — `targets/share/`
`expo-targets`로 만든 iOS 공유 확장(React Native 화면). `npx expo run:ios`가 앱과 확장을 같이 빌드한다.
- 앱을 한 번 열어야 확장이 쓸 capture token이 App Group(`group.com.pqrst.app.<APP_VARIANT>`)에 생긴다.
- 시뮬레이터 Safari: 문장 선택 → 공유 → **표현 저장** (처음엔 공유 시트 맨 끝 "더 보기"에서 켜기)
  - 300자 이하 → "보냈어요" 후 자동 닫힘 / 300자 초과 → 시트에서 줄이고 보내기 / 선택 없이 공유 → 붙여넣기 입력창
- 시뮬레이터 사진: Mac 이미지 파일을 시뮬레이터에 끌어다 놓기 → 사진 앱에서 (선택) 마크업 → 공유 → 표현 저장
- 확장 JS만 번들해 보기: `npx expo export:embed --entry-file targets/share/index.tsx --platform ios --dev false --bundle-output /tmp/share.jsbundle`
- 실기기(12/18): Xcode에서 앱 타깃과 `Share` 타깃 둘 다 Personal Team으로 서명
