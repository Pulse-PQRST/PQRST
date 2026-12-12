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
