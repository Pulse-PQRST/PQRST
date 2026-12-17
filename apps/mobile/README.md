# apps/mobile — PQRST 앱 (Expo SDK 58, Expo Router)

## 처음 한 번
```bash
cd apps/mobile
npm install
cp .env.example .env          # 팀 공통 값(클라우드 dev Supabase URL·publishable 키)이 이미 들어 있음
cp .env.local.example .env.local   # (선택) 사람마다 다른 값 — 개발용 고정 계정
```

| 파일 | 커밋 | 키 | 누가 채우나 |
| --- | --- | --- | --- |
| `apps/mobile/.env` | ✗ (example은 ✓) | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — 앱이 붙을 Supabase. 공개값 | 공통. example 그대로, 로컬 Supabase면 `write-local-env.sh` |
| `apps/mobile/.env.local` | ✗ (example은 ✓) | `EXPO_PUBLIC_DEV_EMAIL`, `EXPO_PUBLIC_DEV_PASSWORD` — 개발용 고정 계정(선택) | 사람마다 |
| 〃 | 〃 | `APPLE_TEAM_ID` — iOS 서명 팀(Xcode → Settings → Accounts의 Team ID). prebuild 뒤에도 서명 팀 유지(선택) | 사람마다 |
| `supabase/functions/.env` | ✗ (example은 ✓) | `ANTHROPIC_API_KEY` — 로컬 함수의 분석·채점 | 공통 비밀값, 팀 안에서 전달 |
| 실행할 때 | — | `APP_VARIANT=<이름>` — 번들 ID 접미사 | 사람마다 |

- secret 키(`sb_secret_…`)는 앱 쪽 env에 두지 않는다. 쓰는 곳은 관리자 레포 `.env.local`과 `create-dev-user.sh`뿐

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
- 시뮬레이터 Safari: 문장 선택 → 공유 → **PQRST** (처음엔 공유 시트 맨 끝 "더 보기"에서 켜기)
  - 300자 이하 → "보냈어요" 후 자동 닫힘 / 300자 초과 → 시트에서 줄이고 보내기 / 선택 없이 공유 → 붙여넣기 입력창
- 시뮬레이터 사진: Mac 이미지 파일을 시뮬레이터에 끌어다 놓기 → 사진 앱에서 (선택) 마크업 → 공유 → PQRST
- 확장 JS만 번들해 보기: `npx expo export:embed --entry-file targets/share/index.tsx --platform ios --dev false --bundle-output /tmp/share.jsbundle`

## 한 바퀴 확인 (시뮬레이터) — Must 흐름
1. 처음 실행 → 온보딩(언어 → 레벨 → 알림 → 시간/건너뛰기 → 공유 방법) → 홈
2. 홈 붙여넣기 칸에 문장 → 보내기 (또는 Safari 공유 → PQRST) → 홈 탭 배지
   - `ANTHROPIC_API_KEY`가 없으면 분석은 "분석 서버 설정이 안 돼 있어요"로 실패 → 직접 입력으로 저장 가능
3. 검토 상세: 추천 표현만 체크됨 · 행 누르면 뜻(원문 뜻만 체크) · 쉬운 단어 펼치기 · 직접 입력 → 저장 → "저장했어요 / 새 뜻이 추가됐어요 / 이미 저장된 표현이에요."
4. 홈 '학습 시작' → 플래시카드(뜻 보기 → 자가 평가) · 빈칸 · 작문 → "오늘 본 표현 N개 · 만든 문장 N개", streak +1
5. 설정에서 알림 시간을 바꾸면 알림이 다시 예약된다 (실제 도착은 실기기에서 확인)
6. 저장 목록 → 표현 → "N번 저장함", 뜻 추가

## 실기기 (iPhone, 무료 Personal Team)
```bash
APP_VARIANT=hyeonu npx expo run:ios --device <UDID> --configuration Release   # Release라 Mac·Metro 없이 동작
```
- 처음 한 번: `.env.local`에 `APPLE_TEAM_ID=<Personal Team ID>` (없으면 prebuild 뒤 서명 팀이 빠짐)
- 빌드 중 키체인 암호 창이 프레임워크마다 뜨면: `security set-key-partition-list -S apple-tool:,apple:,codesign: -s ~/Library/Keychains/login.keychain-db` (Mac 로그인 암호)
- 아이폰 설정 → 일반 → VPN 및 기기 관리 → 개발자 앱 신뢰
- 프로비저닝 프로필은 7일마다 만료 → 다시 설치

## 웹 — 배포 중단 (12/15)
- 임시 버전은 `HYE0NU/PQRST_web_legacy`(보관)에만. `*.web.tsx` 대체 코드는 남아 있지만 배포·CI 대상이 아님

## Android APK
- `eas build -p android --profile preview` → 설치 링크 (Expo 계정 로그인 필요, 무료 대기열)
- `.env`는 EAS에 올라가지 않음 → 처음 한 번 `EXPO_PUBLIC_SUPABASE_*`를 EAS 환경변수로 (루트 `README.md` Android 절)
- 공유 받기: 다른 앱 공유 시트(텍스트·사진 한 장)와 텍스트 선택 메뉴 'PQRST에 저장' → 앱의 /share 화면 → 보낸 뒤 원래 앱으로 (`modules/share-intent`, `plugins/withShareIntent.js`)
- 로컬 알림 있음 (Android 13+는 온보딩 알림 단계에서 권한 요청)
- 로컬 빌드: JDK 17 + Android SDK(compileSdk 37) → `npx expo prebuild -p android` → `cd android && ./gradlew :app:assembleDebug`

## 개발용 고정 계정
시뮬레이터를 지우거나 다시 설치할 때마다 새 익명 사용자가 생기지 않게.
1. 계정 만들기 (이메일 인증 없이) — 둘 중 하나. 사람마다 하나
   - 레포 루트에서 `./supabase/scripts/create-dev-user.sh <이메일>` (비밀번호는 실행 중에 물음, secret 키는 환경변수 또는 관리자 레포의 `.env.local`에서 읽음 — 스크립트 주석 참고). 관리자 웹 계정은 뒤에 `--admin`
   - 또는 Supabase 대시보드 → Authentication → Users → Add user → Create new user (**Auto Confirm User** 체크)
2. `apps/mobile/.env.local` (커밋 안 됨, `cp .env.local.example .env.local`)
   ```
   EXPO_PUBLIC_DEV_EMAIL=...
   EXPO_PUBLIC_DEV_PASSWORD=...
   ```
3. Metro를 다시 시작(`npx expo start --clear` 또는 `npx expo run:ios`) → 앱을 열면 그 계정으로 로그인. 설정 → 로그인에 이메일이 보이면 됨
- 예전 익명 세션이 남아 있어도 개발 계정으로 바꿔 들어감. 빼면 다시 익명
- EAS 빌드에는 넣지 않는다 (`.env.local`은 git·EAS 업로드에서 빠짐). 로컬에서 `expo export`로 직접 배포하면 번들에 들어가니 주의
