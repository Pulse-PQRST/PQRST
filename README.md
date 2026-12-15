# PQRST (가칭, Prototype)

다른 앱에서 본 외국어 표현을 **공유 시트 한 번으로 저장**하면, AI가 저장할 만한 표현과 뜻을 뽑아 주고 **FSRS 간격 반복**으로 복습시켜 주는 앱입니다.

- 학습 언어: 영어 · 스페인어 · 일본어 · 중국어 (뜻 풀이는 한국어)
- iOS 우선. Android는 공유 시트 없이 앱 안 추가 + 로컬 알림까지
- 앱 `apps/mobile/` (Expo SDK 58 · React Native · TypeScript · Expo Router) / 백엔드 `supabase/` (Postgres + RLS · 익명 로그인 · Edge Functions · Storage) / AI Anthropic API (`claude-haiku-5-5`) / 복습 스케줄 `ts-fsrs`
- 관리자 웹은 별도 레포 `HYE0NU/PQRST_admin`

자세한 범위·결정은 [`docs/plan.md`](docs/plan.md), DB 구조는 [`docs/schema.md`](docs/schema.md), 앱 개발 메모는 [`apps/mobile/README.md`](apps/mobile/README.md)에 있습니다.

## 기능

| 기능 | 설명 | iOS | Android |
| --- | --- | :-: | :-: |
| 온보딩 (F0) | 학습 언어(여러 개) → 언어별 레벨('잘 모르겠어요'는 A1 + 자동 조정) → 알림 → 공유 방법 안내 | ✓ | ✓ |
| 텍스트 공유 (F1) | Safari 등에서 문장 선택 → 공유 → **표현 저장**. 300자 이하 1문장은 바로 전송 후 "보냈어요"로 닫힘, 길면 시트 안에서 문장 고르기·직접 고치기 | ✓ | — |
| 스크린샷 공유 (F2) | 사진 앱에서 (선택) 크롭·마크업 → 공유 → 이미지 통째로 분석 | ✓ | — |
| 앱 안 추가 | 홈 입력칸에 문장 붙여넣기, 사진 추가 | ✓ | ✓ |
| AI 분석 · 검토 (F5) | 분석 중·완료·실패·중복 상태, 실패는 다시 시도. 추천 표현·원문 뜻만 기본 체크, 쉬운 단어 접기, 뜻 수정, 직접 입력(AI가 뜻 채움). 분석이 끝나면 홈 탭 배지 | ✓ | ✓ |
| 재저장 (F7) | 이미 있는 표현이면 "이미 저장된 표현이에요." / 새 뜻이면 "새 뜻이 추가됐어요" — 문맥 추가·복습 일정 조정은 서버가 처리 | ✓ | ✓ |
| 오늘의 퀴즈 (F6) | 플래시카드(자가 평가) · 빈칸 · 작문. 악센트·띄어쓰기·가나·병음 성조 차이는 정답 + 올바른 표기. 결과 "오늘 본 표현 N개 · 만든 문장 N개", 연속 학습일 | ✓ | ✓ |
| 복습 알림 (F8) | 로컬 알림. 최근 공부 시간대 자동 + 직접 추가 최대 5개, 21시 재촉, 알림 받지 않을 시간 | ✓ | ✓ |
| 저장 목록 · 설정 (F9) | 목록·정렬·표현 상세·뜻 편집·뜻 추가. 학습 언어 순서, 언어별 레벨, 출제량(5~30), 알림 설정은 계정(DB)에 저장 | ✓ | ✓ |

원격 푸시는 없습니다(무료 Apple 계정). 웹(Expo web) 배포는 12/15에 중단했습니다.

## 준비물

- Node.js 22, npm
- [Supabase CLI](https://supabase.com/docs/guides/local-development) (로컬 백엔드를 띄울 때만), Docker
- iOS: macOS + Xcode(iOS 시뮬레이터), CocoaPods
- Android: Android Studio(SDK · 에뮬레이터) + JDK 17, 또는 Expo 계정(EAS 클라우드 빌드)

> Expo Go는 쓰지 않습니다 — 공유 확장이 동작하지 않습니다. 항상 개발 빌드(`expo run:*`)로 실행합니다. `ios/`·`android/`는 생성물이라 커밋하지 않습니다.

## 개발 환경 변수 (`.env`, `.env.local`)

```bash
cd apps/mobile
npm install
cp .env.example .env               # 필수 — 팀 공통 값이 이미 들어 있음
cp .env.local.example .env.local   # 선택 — 사람마다 다른 값
```

두 파일 모두 git에 올라가지 않습니다(`*.example`만 커밋). `.env.local`이 `.env`보다 우선합니다. 값을 바꾼 뒤에는 Metro를 캐시 없이 다시 켭니다: `npx expo start -c`

### `apps/mobile/.env` — 앱이 붙을 Supabase (팀 공통)

| 키 | 값 |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable 키 (`sb_publishable_…`) |

- `.env.example`에 클라우드 dev 프로젝트 값이 그대로 들어 있어서 복사만 하면 됩니다. 둘 다 앱 번들에 들어가는 공개값입니다.
- **로컬 Supabase**에 붙이려면 레포 루트에서:
  ```bash
  supabase start                              # 마이그레이션 자동 적용
  ./apps/mobile/scripts/write-local-env.sh    # supabase status 값으로 apps/mobile/.env를 덮어씀
  supabase functions serve                    # Edge Functions (다른 터미널)
  ```
- secret 키(`sb_secret_…`)는 절대 `EXPO_PUBLIC_*`로 넣지 않습니다. legacy anon·service_role 키도 쓰지 않습니다.

### `apps/mobile/.env.local` — 사람마다 다른 값 (선택)

| 키 | 용도 |
| --- | --- |
| `EXPO_PUBLIC_DEV_EMAIL`, `EXPO_PUBLIC_DEV_PASSWORD` | 개발용 고정 계정. 있으면 익명 대신 이 계정으로 로그인 → 시뮬레이터를 지우거나 다시 설치해도 같은 사용자·기록 |
| `APPLE_TEAM_ID` | iOS 서명 팀(Xcode → Settings → Accounts → Personal Team의 10자리 Team ID). 없으면 prebuild 뒤 Xcode에서 매번 Team을 다시 골라야 함 |

개발용 계정 만들기(사람마다 하나, 이메일 인증 없이):

```bash
# 레포 루트에서 — 비밀번호는 실행 중에 물음. secret 키는 환경변수 SUPABASE_URL·SUPABASE_SECRET_KEY 또는 ../PQRST_admin/.env.local에서 읽음
./supabase/scripts/create-dev-user.sh <이메일>
```

또는 Supabase 대시보드 → Authentication → Users → Add user (**Auto Confirm User** 체크).

> `EXPO_PUBLIC_DEV_*`는 번들에 들어갑니다. `.env.local`은 EAS 빌드에 올라가지 않지만, 이 파일이 있는 채로 `expo export` 배포는 하지 마세요.

### `supabase/functions/.env` — 로컬 Edge Functions (팀 공통 비밀값)

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

| 키 | 용도 |
| --- | --- |
| `ANTHROPIC_API_KEY` | 로컬 `supabase functions serve`의 분석·채점. 팀 안에서만 전달. 없으면 분석이 "분석 서버 설정이 안 돼 있어요"로 실패(직접 입력 저장은 가능) |

클라우드 dev 프로젝트를 쓸 때는 필요 없습니다(클라우드 함수는 `supabase secrets`에 이미 설정됨).

### 실행할 때 붙이는 값 — `APP_VARIANT`

무료 Apple Personal Team은 사람마다 번들 ID를 따로 써야 해서, env 파일이 아니라 실행 명령에 붙입니다.

```
APP_VARIANT=<이름>  →  번들 ID com.pqrst.app.<이름>, App Group group.com.pqrst.app.<이름>
```

빼면 `dev`, `production`이면 접미사 없는 `com.pqrst.app`입니다(`app.config.ts`).

## iOS 설치 · 빌드

### 시뮬레이터

```bash
cd apps/mobile
APP_VARIANT=<이름> npx expo run:ios
```

앱과 공유 확장(`targets/share/`)이 같이 빌드됩니다. 온보딩 첫 화면("어떤 언어를 배우고 있나요?")이 뜨면 서버 연결까지 된 것입니다.

공유 확장 쓰기:
1. 앱을 한 번 열어야 확장이 쓸 토큰이 App Group에 생깁니다.
2. Safari에서 문장 선택 → 공유 → **표현 저장** (처음엔 공유 시트 맨 끝 "더 보기"에서 켜기)
3. 스크린샷: Mac 이미지 파일을 시뮬레이터에 끌어다 놓기 → 사진 앱 → 공유 → 표현 저장

### 실기기 (iPhone, 무료 Personal Team)

```bash
cd apps/mobile
# .env.local에 APPLE_TEAM_ID를 먼저 넣어 둠
APP_VARIANT=<이름> npx expo run:ios --device <UDID> --configuration Release   # Release라 Mac·Metro 없이 동작
```

- 아이폰 설정 → 일반 → VPN 및 기기 관리 → 개발자 앱 신뢰
- 무료 계정 프로비저닝 프로필은 **7일마다 만료** → 다시 설치
- 빌드 중 키체인 암호 창이 계속 뜨면: `security set-key-partition-list -S apple-tool:,apple:,codesign: -s ~/Library/Keychains/login.keychain-db` (Mac 로그인 암호 입력)

TestFlight·App Store 배포는 유료 계정이 필요해서 하지 않습니다(`eas.json`의 `production` 프로필만 남겨 둠).

## Android 설치 · 빌드

Android에는 공유 시트가 없습니다. 홈 화면에서 앱 안 추가로 저장하고, 로컬 알림은 동작합니다(Android 13+는 온보딩 알림 단계에서 권한 요청).

### APK 받기 (EAS 클라우드 빌드) — 배포용

```bash
npm install -g eas-cli
eas login                                        # Expo 계정
cd apps/mobile
eas build -p android --profile preview           # APK, APP_VARIANT=preview
```

빌드가 끝나면 나오는 링크(또는 QR)를 Android 기기에서 열어 APK를 설치합니다(출처를 알 수 없는 앱 설치 허용 필요). 무료 플랜이라 대기열이 있을 수 있습니다.

> **EAS 빌드에는 `.env`가 올라가지 않습니다**(`.gitignore` 대상). 처음 한 번, `.env.example`의 공개값 두 개를 EAS 환경변수(preview 환경)에 넣어 두세요. 안 넣으면 앱이 "서버에 연결하지 못했어요"로 멈춥니다.
> ```bash
> eas env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_URL --value <.env.example의 값>
> eas env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value <.env.example의 값>
> ```
> secret 키는 넣지 않습니다. `internal` 배포 프로필은 기본으로 preview 환경을 씁니다.

### 로컬 개발 빌드 (에뮬레이터 · USB 기기)

```bash
cd apps/mobile
APP_VARIANT=<이름> npx expo run:android          # Android Studio 에뮬레이터를 켜 두거나 USB 디버깅 기기 연결
```

에뮬레이터에서 로컬 Supabase(`127.0.0.1`)에 붙으려면 `.env`의 URL을 `http://10.0.2.2:54321`로 바꾸거나 클라우드 dev 값을 쓰세요.

## 확인 명령

```bash
cd apps/mobile
npx tsc --noEmit
npx expo lint
npm test
npm run gen:types     # supabase start 상태에서 DB 타입 → src/lib/database.types.ts
```

## 레포 구조

```
apps/mobile/          Expo 앱 (src/app 화면, targets/share iOS 공유 확장)
supabase/migrations/  DB 마이그레이션 (docs/schema.md를 따름)
supabase/functions/   Edge Functions: capture · analyze · confirm · define · grade (+ _shared/prompts)
supabase/scripts/     개발용 계정 만들기, 스모크 테스트
docs/                 plan · schema · questions
```

비밀값(`.env*`, 키, 토큰)은 커밋하지 않습니다. `main`에 직접 푸시하지 않고 브랜치 → PR로 작업합니다.
