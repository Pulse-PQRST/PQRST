# Pullin’ (Prototype)

다른 앱에서 본 외국어 표현을 공유 시트로 한 번에 저장하는 앱이다. AI가 저장할 만한 표현과 뜻을 뽑아 주고, FSRS 간격 반복으로 복습시킨다.

- 학습 언어는 영어·스페인어·프랑스어·일본어·중국어다. 뜻 풀이는 한국어로 한다.
- iOS가 우선이다. Android는 공유 받기, 앱 안 추가, 로컬 알림을 지원한다.
- 앱: `apps/mobile/` (Expo SDK 58, React Native, TypeScript, Expo Router)
- 백엔드: `supabase/` (Postgres + RLS, 익명 로그인, Edge Functions, Storage)
- AI: Anthropic API (`claude-haiku-5-5`)
- 복습 스케줄: `ts-fsrs`
- 관리자 웹은 별도 레포 `HYE0NU/PQRST_admin`에 있다.

범위와 결정은 [`docs/plan.md`](docs/plan.md), DB 구조는 [`docs/schema.md`](docs/schema.md), 앱 개발 메모는 [`apps/mobile/README.md`](apps/mobile/README.md)에 있다.

## 기능

| 기능 | 설명 | iOS | Android |
| --- | --- | :-: | :-: |
| 온보딩 (F0) | 학습 언어를 여러 개 고르고 언어마다 난이도를 정한다. '잘 모르겠어요'는 A1에서 시작해 자동으로 맞춘다. 언어마다 관심사를 고르면 그 주제의 기본 덱 30개를 받는다. 이어서 저장하는 법을 보고, 자동 저장 여부와 하루 알림 횟수를 고른다. 계정은 마지막 '시작하기'에서 만든다. | ✓ | ✓ |
| 텍스트 공유 (F1) | Safari 등에서 문장을 골라 공유하고 Pullin’을 누른다. 300자 이하 한 문장은 바로 보내고 "보냈어요"를 띄운 뒤 닫힌다. 더 길면 시트 안에서 문장을 고르거나 직접 고친다. | ✓ | ✓ |
| 스크린샷 공유 (F2) | 사진 앱에서 원하면 크롭이나 마크업을 하고 공유한다. 이미지를 통째로 분석한다. | ✓ | ✓ |
| 앱 안 추가 | 홈 입력칸에 문장을 붙여넣거나 사진을 추가한다. | ✓ | ✓ |
| AI 분석·검토 (F5) | 분석 중, 완료, 실패, 중복 상태를 보여 준다. 실패하면 다시 시도할 수 있다. 추천 표현과 원문 뜻만 기본으로 체크된다. 쉬운 단어는 접혀 있다. 뜻을 고치거나 표현을 직접 입력할 수 있고, 직접 입력하면 AI가 뜻을 채운다. 분석이 끝나면 홈 탭에 배지가 붙는다. | ✓ | ✓ |
| 재저장 (F7) | 이미 있는 표현이면 "이미 저장된 표현이에요.", 새 뜻이면 "새 뜻이 추가됐어요"를 띄운다. 문맥 추가와 복습 일정 조정은 서버가 한다. | ✓ | ✓ |
| 오늘의 퀴즈 (F6) | 플래시카드(자가 평가), 빈칸, 작문. 악센트나 띄어쓰기만 다르거나 가나로 쓴 답은 정답으로 보고 올바른 표기를 보여 준다. 결과 화면은 "오늘 푼 문제 N개 · 만든 문장 N개"와 연속 학습일이다. | ✓ | ✓ |
| 복습 알림 (F8) | 로컬 알림. 하루 횟수, 방해 금지 시간, Streak 알림만 정하면 시각은 최근 학습 시간대로 정해진다. | ✓ | ✓ |
| 저장 목록·설정 (F9) | 목록, 정렬, 표현 상세, 뜻 편집·추가·삭제. 학습 언어 순서, 언어별 레벨, 하루 문제 개수(5~30), 알림 설정은 계정(DB)에 저장한다. | ✓ | ✓ |

## 준비물

- Node.js 22, npm
- [Supabase CLI](https://supabase.com/docs/guides/local-development)와 Docker. 로컬 백엔드를 띄울 때만 필요하다.
- iOS: macOS, Xcode(iOS 시뮬레이터), CocoaPods
- Android: Android Studio(SDK, 에뮬레이터)와 JDK 17. 또는 EAS 클라우드 빌드용 Expo 계정

항상 개발 빌드(`expo run:*`)로 실행한다. `ios/`, `android/`는 생성물이라 커밋하지 않는다.

## 개발 환경 변수 (`.env`, `.env.local`)

```bash
cd apps/mobile
npm install
cp .env.example .env               # 필수. 팀 공통 값이 이미 들어 있음
cp .env.local.example .env.local   # 선택. 사람마다 다른 값
```

두 파일 모두 git에 올라가지 않는다. `*.example`만 커밋한다. `.env.local`이 `.env`보다 우선한다.
값을 바꾼 뒤에는 Metro를 캐시 없이 다시 켠다: `npx expo start -c`

### `apps/mobile/.env`: 앱이 붙을 Supabase (팀 공통)

| 키 | 값 |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable 키 (`sb_publishable_…`) |

- `.env.example`에 클라우드 dev 프로젝트 값이 들어 있어서 복사만 하면 된다. 둘 다 앱 번들에 들어가는 공개값이다.
- 로컬 Supabase에 붙이려면 레포 루트에서 아래를 실행한다.
  ```bash
  supabase start                              # 마이그레이션 자동 적용
  ./apps/mobile/scripts/write-local-env.sh    # supabase status 값으로 apps/mobile/.env를 덮어씀
  supabase functions serve                    # Edge Functions (다른 터미널)
  ```
- secret 키(`sb_secret_…`)는 절대 `EXPO_PUBLIC_*`로 넣지 않는다.

### `apps/mobile/.env.local`: 사람마다 다른 값 (선택)

| 키 | 용도 |
| --- | --- |
| `APPLE_TEAM_ID` | iOS 서명 팀. Xcode → Settings → Accounts → Personal Team에서 10자리 Team ID를 본다. 없으면 prebuild 뒤 Xcode에서 매번 Team을 다시 골라야 한다. |

테스트 계정이 필요하면 이메일 인증 없이 만들 수 있다. 앱에서는 온보딩 첫 화면의 로그인으로 들어간다.

```bash
# 레포 루트에서. 비밀번호는 실행 중에 묻는다.
# secret 키는 환경변수 SUPABASE_URL, SUPABASE_SECRET_KEY 또는 ../PQRST_admin/.env.local에서 읽는다.
./supabase/scripts/create-dev-user.sh <이메일>
```

Supabase 대시보드 → Authentication → Users → Add user에서 만들어도 된다. 이때 Auto Confirm User를 체크한다.

스크립트로 만든 계정은 `app_metadata.role`이 `dev`라서 한 사람 하루 AI 한도를 받지 않는다. 이미 있는 계정은 대시보드 SQL Editor에서 붙인다. 관리자 계정(`role = admin`)은 그대로 둔다.

```sql
update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"role":"dev"}'
 where email = '<이메일>' and raw_app_meta_data ->> 'role' is distinct from 'admin';
```

### `supabase/functions/.env`: 로컬 Edge Functions (팀 공통 비밀값)

```bash
cp supabase/functions/.env.example supabase/functions/.env
```

| 키 | 용도 |
| --- | --- |
| `ANTHROPIC_API_KEY` | 로컬 `supabase functions serve`에서 분석과 채점에 쓴다. 팀 안에서만 전달한다. 없으면 분석이 "분석 서버 설정이 안 돼 있어요"로 실패한다. 직접 입력 저장은 된다. |

클라우드 dev 프로젝트를 쓸 때는 필요 없다. 클라우드 함수에는 `supabase secrets`로 이미 설정돼 있다.

### 실행할 때 붙이는 값: `APP_VARIANT`

무료 Apple Personal Team은 사람마다 번들 ID를 따로 써야 한다. 그래서 env 파일이 아니라 실행 명령에 붙인다.

```
APP_VARIANT=<이름>  →  번들 ID com.pullin.app.<이름>, App Group group.com.pullin.app.<이름>
```

빼면 `dev`가 된다. `production`이면 접미사 없는 `com.pullin.app`이다(`app.config.ts`).

## iOS 설치·빌드

### 시뮬레이터

```bash
cd apps/mobile
APP_VARIANT=<이름> npx expo run:ios
```

앱과 공유 확장(`targets/share/`)이 같이 빌드된다. 온보딩 첫 화면("어떤 언어를 배우고 있나요?")이 뜨면 서버 연결까지 된 것이다.

공유 확장 쓰기
1. 앱을 한 번 열어야 확장이 쓸 토큰이 App Group에 생긴다.
2. Safari에서 문장을 골라 공유하고 Pullin’을 누른다. 처음에는 공유 시트 맨 끝 "더 보기"에서 켜야 한다.
3. 스크린샷은 Mac 이미지 파일을 시뮬레이터에 끌어다 놓은 뒤 사진 앱에서 공유한다.

### 실기기 (iPhone, 무료 Personal Team)

```bash
cd apps/mobile
# .env.local에 APPLE_TEAM_ID를 먼저 넣어 둔다
APP_VARIANT=<이름> npx expo run:ios --device <UDID> --configuration Release   # Release라 Mac·Metro 없이 동작
```

- 아이폰 설정 → 일반 → VPN 및 기기 관리에서 개발자 앱을 신뢰한다.
- 무료 계정 프로비저닝 프로필은 7일마다 만료된다. 그때 다시 설치한다.
- 빌드 중 키체인 암호 창이 계속 뜨면 `security set-key-partition-list -S apple-tool:,apple:,codesign: -s ~/Library/Keychains/login.keychain-db`를 실행하고 Mac 로그인 암호를 넣는다.

iPhone 배포는 TestFlight로 한다. 팀원은 내부 테스트로 먼저 시작하고, 팀 밖 사람은 외부 테스트로 받는다. `eas.json`의 `production` 프로필을 쓰고, 준비할 것은 `docs/plan.md` §9에 있다. App Store에는 아직 올리지 않는다.

## Android 설치·빌드

Android는 다른 앱의 공유 시트와 텍스트 선택 메뉴 'Pullin’에 저장'으로 받는다. 홈 화면의 앱 안 추가도 된다. 로컬 알림도 동작하고, Android 13 이상은 온보딩 알림 단계에서 권한을 요청한다.

### APK 받기 (EAS 클라우드 빌드, 배포용)

```bash
npm install -g eas-cli
eas login                                        # Expo 계정
cd apps/mobile
eas build -p android --profile preview           # APK, APP_VARIANT=preview
```

빌드가 끝나면 나오는 링크나 QR을 Android 기기에서 열어 APK를 설치한다. 출처를 알 수 없는 앱 설치를 허용해야 한다. 무료 플랜이라 대기열이 있을 수 있다.

> EAS 빌드에는 `.env`가 올라가지 않는다(`.gitignore` 대상). 처음 한 번 `.env.example`의 공개값 두 개를 EAS 환경변수(preview 환경)에 넣어 둔다. 안 넣으면 앱이 "서버에 연결하지 못했어요"에서 멈춘다.
> ```bash
> eas env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_URL --value <.env.example의 값>
> eas env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value <.env.example의 값>
> ```
> secret 키는 넣지 않는다. `internal` 배포 프로필은 기본으로 preview 환경을 쓴다.

### 로컬 개발 빌드 (에뮬레이터, USB 기기)

```bash
cd apps/mobile
APP_VARIANT=<이름> npx expo run:android          # Android Studio 에뮬레이터를 켜 두거나 USB 디버깅 기기 연결
```

에뮬레이터에서 로컬 Supabase(`127.0.0.1`)에 붙으려면 `.env`의 URL을 `http://10.0.2.2:54321`로 바꾼다. 아니면 클라우드 dev 값을 쓴다.

## 확인 명령

```bash
cd apps/mobile
npx tsc --noEmit
npx expo lint
npm test
```

## 레포 구조

```
apps/mobile/          Expo 앱 (src/app 화면, targets/share iOS 공유 확장)
apps/oauth-consent/   Claude 연결 동의 페이지 (Vercel)
supabase/migrations/  DB 마이그레이션 (docs/schema.md를 따름)
supabase/live-functions.sql  지금 살아 있는 DB 함수 모음 (읽기용, CI가 마이그레이션과 비교)
supabase/functions/   Edge Functions: capture, analyze, confirm, define, grade, sense-items, link-email, delete-account, mcp (+ _shared/prompts)
supabase/tests/db/    DB 테스트 (주제별 SQL, 전부 rollback)
supabase/decks/       기본 덱 원본
supabase/scripts/     테스트 계정 만들기, 스모크 테스트, 덱 만들기
docs/                 plan, schema, questions
```

비밀값(`.env*`, 키, 토큰)은 커밋하지 않는다. `main`에 직접 푸시하지 않고 브랜치를 만들어 PR로 작업한다.
