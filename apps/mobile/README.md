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
./apps/mobile/scripts/write-local-env.sh   # supabase status의 API URL·Publishable key → apps/mobile/.env
supabase functions serve       # /capture 등 (다른 터미널)

# apps/mobile에서 — APP_VARIANT는 사람마다 다르게 (무료 Personal Team 번들 ID 충돌 방지)
APP_VARIANT=hyeonu npx expo run:ios
```
온보딩 첫 화면("어떤 언어를 배우고 있나요?")이 뜨면 익명 로그인 → profiles 트리거 → RLS 조회까지 동작하는 것. 서버에 못 붙으면 "서버에 연결하지 못했어요"가 뜬다. 온보딩 뒤 설정 탭 "계정"에 익명 ID가 보인다.

분석까지 돌리려면 레포 루트 `supabase/functions/.env`(커밋 금지)에 `ANTHROPIC_API_KEY=...`를 넣고 `supabase functions serve`.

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

## 한 바퀴 확인 (시뮬레이터) — Must 흐름
1. 처음 실행 → 온보딩(언어 → 레벨 → 알림 → 시간/건너뛰기 → 공유 방법) → 홈
2. 홈 붙여넣기 칸에 문장 → 보내기 (또는 Safari 공유 → 표현 저장) → 검토 탭 배지
   - `ANTHROPIC_API_KEY`가 없으면 분석은 "분석 서버 설정이 안 돼 있어요"로 실패 → 직접 입력으로 저장 가능
3. 검토 상세: 추천 표현만 체크됨 · 행 누르면 뜻(원문 뜻만 체크) · 쉬운 단어 펼치기 · 직접 입력 → 저장 → "저장했어요 / 새 뜻이 추가됐어요 / 이미 저장된 표현이에요."
4. 홈 '학습 시작' → 플래시카드(뜻 보기 → 자가 평가) · 빈칸 · 작문 → "오늘 본 표현 N개 · 만든 문장 N개", streak +1
5. 설정에서 학습 시간을 바꾸면 알림이 다시 예약된다 (시뮬레이터: 시간을 1~2분 뒤로 바꿔서 확인하려면 `src/lib/notifications.ts`의 STUDY_TIMES에 임시로 추가)
6. 저장 목록 → 표현 → "N번 저장함", 뜻 추가

## 웹 (plan.md §11.1) — 같은 코드를 Vercel에
- 로컬: `npx expo start --web` (함수 호출은 CORS 들어간 함수가 배포돼 있어야 함)
- 내보내기: `APP_VARIANT=web npx expo export --platform web` → `dist/` (Vercel 설정은 `vercel.json`, Root Directory `apps/mobile`)
- 웹에서 빠지는 것: 공유 시트·capture token, 로컬 알림(0-4 안내, 설정 알림 묶음 숨김). iOS 전용 컨트롤은 `*.ios.tsx`, 웹·Android 대체는 같은 이름의 `.tsx`
- 템플릿·PWA: `public/index.html`(아래 탭 막대 CSS 포함), `public/manifest.json`

## Android APK (plan.md §11.2)
- `eas build -p android --profile preview` → 설치 링크 (Expo 계정 로그인 필요, 무료 대기열)
- 공유 시트 없음, 로컬 알림 있음 (Android 13+는 0-4에서 권한 요청)

## 개발용 고정 계정 (12/14)
시뮬레이터를 지우거나 다시 설치할 때마다 새 익명 사용자가 생기지 않게.
1. 계정 만들기 (이메일 인증 없이) — 둘 중 하나. 사람마다 하나
   - 레포 루트에서 `./supabase/scripts/create-dev-user.sh <이메일>` (비밀번호는 실행 중에 물음, secret 키는 `apps/web/.env.local`에서 읽음). 관리자 웹 계정은 뒤에 `--admin`
   - 또는 Supabase 대시보드 → Authentication → Users → Add user → Create new user (**Auto Confirm User** 체크)
2. `apps/mobile/.env.local` (커밋 안 됨)
   ```
   EXPO_PUBLIC_DEV_EMAIL=...
   EXPO_PUBLIC_DEV_PASSWORD=...
   ```
3. Metro를 다시 시작(`npx expo start --clear` 또는 `npx expo run:ios`) → 앱을 열면 그 계정으로 로그인. 설정 → 로그인에 이메일이 보이면 됨
- 예전 익명 세션이 남아 있어도 개발 계정으로 바꿔 들어감. 빼면 다시 익명
- Vercel·EAS 빌드에는 넣지 않는다 (`.env.local`은 git·EAS 업로드에서 빠짐). 로컬에서 `expo export`로 직접 배포하면 번들에 들어가니 주의
