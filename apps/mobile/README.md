# apps/mobile: PQRST 앱 (Expo SDK 58, Expo Router)

## 처음 한 번
```bash
cd apps/mobile
npm install
cp .env.example .env               # 팀 공통 값(클라우드 dev Supabase URL, publishable 키)이 이미 들어 있음
cp .env.local.example .env.local   # 선택. 사람마다 다른 값(개발용 고정 계정)
```

| 파일 | 커밋 | 키 | 누가 채우나 |
| --- | --- | --- | --- |
| `apps/mobile/.env` | ✗ (example은 ✓) | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. 앱이 붙을 Supabase, 공개값 | 공통. example 그대로 쓰고, 로컬 Supabase면 `write-local-env.sh` |
| `apps/mobile/.env.local` | ✗ (example은 ✓) | `EXPO_PUBLIC_DEV_EMAIL`, `EXPO_PUBLIC_DEV_PASSWORD`. 개발용 고정 계정(선택) | 사람마다 |
| 〃 | 〃 | `APPLE_TEAM_ID`. iOS 서명 팀(Xcode → Settings → Accounts의 Team ID). prebuild 뒤에도 서명 팀이 유지된다(선택) | 사람마다 |
| `supabase/functions/.env` | ✗ (example은 ✓) | `ANTHROPIC_API_KEY`. 로컬 함수의 분석과 채점 | 공통 비밀값, 팀 안에서 전달 |
| 실행할 때 | | `APP_VARIANT=<이름>`. 번들 ID 접미사 | 사람마다 |

secret 키(`sb_secret_…`)는 앱 쪽 env에 두지 않는다. 쓰는 곳은 관리자 레포 `.env.local`과 `create-dev-user.sh`뿐이다.

## 로컬 Supabase에 붙여서 실행 (iOS 시뮬레이터)
```bash
# 레포 루트에서
supabase start                             # 마이그레이션 자동 적용
./apps/mobile/scripts/write-local-env.sh   # supabase status의 API URL, Publishable key → apps/mobile/.env
supabase functions serve                   # /capture 등 (다른 터미널)

# apps/mobile에서. 무료 Personal Team 번들 ID가 겹치지 않게 APP_VARIANT는 사람마다 다르게
APP_VARIANT=hyeonu npx expo run:ios
```
온보딩 첫 화면("어떤 언어를 배우고 있나요?")이 뜨면 앱이 서버에 붙은 것이다. 서버에 못 붙으면 "서버에 연결하지 못했어요"가 뜬다. 익명 계정은 온보딩 마지막 '시작하기'에서 만들어지고, 이때 profiles 트리거와 RLS 조회가 돈다. 설정 탭 '계정'의 '이메일 연결'에서 연결 상태를 볼 수 있다.

분석까지 돌리려면 레포 루트 `supabase/functions/.env`에 `ANTHROPIC_API_KEY=...`를 넣고 `supabase functions serve`를 켠다. 이 파일은 커밋하지 않는다.

## 확인 명령
```bash
npx tsc --noEmit
npx expo lint
npm run gen:types              # supabase start 상태에서 DB 타입 생성 → src/lib/database.types.ts
```

Expo Go는 공유 확장이 안 돼서 쓰지 않는다. `ios/`, `android/`는 생성물이라 커밋하지 않는다.

## 공유 확장 (F1 텍스트, F2 스크린샷): `targets/share/`
`expo-targets`로 만든 iOS 공유 확장이다. 화면은 React Native로 그린다. `npx expo run:ios`가 앱과 확장을 같이 빌드한다.
- 앱을 한 번 열어야 확장이 쓸 capture token이 App Group(`group.com.pqrst.app.<APP_VARIANT>`)에 생긴다.
- 시뮬레이터 Safari에서 문장을 골라 공유하고 PQRST를 누른다. 처음에는 공유 시트 맨 끝 "더 보기"에서 켜야 한다.
  - 300자 이하는 "보냈어요"를 띄우고 저절로 닫힌다.
  - 300자를 넘으면 시트에서 줄인 뒤 보낸다.
  - 아무것도 고르지 않고 공유하면 붙여넣기 입력창이 뜬다.
- 시뮬레이터 사진은 Mac 이미지 파일을 시뮬레이터에 끌어다 놓고 사진 앱에서 공유한다. 원하면 먼저 마크업을 한다.
- 확장 JS만 번들해 보기: `npx expo export:embed --entry-file targets/share/index.tsx --platform ios --dev false --bundle-output /tmp/share.jsbundle`

## 시뮬레이터에서 Must 흐름 한 바퀴
1. 처음 실행하면 온보딩(언어 → 레벨 → 저장하는 법 → 자동 저장 → 알림 → '시작하기')을 지나 홈으로 간다.
2. 홈 붙여넣기 칸에 문장을 넣고 보낸다. Safari에서 PQRST로 공유해도 된다. 분석이 끝나면 홈 탭에 배지가 붙는다.
   - `ANTHROPIC_API_KEY`가 없으면 분석은 "분석 서버 설정이 안 돼 있어요"로 실패한다. 이때도 직접 입력으로 저장할 수 있다.
3. 검토 상세를 본다.
   - 추천 표현만 체크돼 있다. 행을 누르면 뜻이 보이고, 원문 뜻만 체크돼 있다.
   - 쉬운 단어를 펼치거나 직접 입력해 본다.
   - 저장하면 "저장했어요", "새 뜻이 추가됐어요", "이미 저장된 표현이에요." 중 하나가 뜬다.
4. 홈 '학습 시작'에서 플래시카드(뜻 보기 후 자가 평가), 빈칸, 작문을 푼다. 결과는 "오늘 푼 문제 N개 · 만든 문장 N개"다. 오늘 목표를 채우면 streak이 1 오른다.
5. 설정에서 알림 시간을 바꾸면 알림이 다시 예약된다. 실제로 도착하는지는 실기기에서 본다.
6. 저장 목록에서 표현을 열면 "N번 저장함"이 보이고 뜻을 추가할 수 있다.

## 실기기 (iPhone, 무료 Personal Team)
```bash
APP_VARIANT=hyeonu npx expo run:ios --device <UDID> --configuration Release   # Release라 Mac·Metro 없이 동작
```
- 처음 한 번 `.env.local`에 `APPLE_TEAM_ID=<Personal Team ID>`를 넣는다. 없으면 prebuild 뒤 서명 팀이 빠진다.
- 빌드 중 키체인 암호 창이 프레임워크마다 뜨면 `security set-key-partition-list -S apple-tool:,apple:,codesign: -s ~/Library/Keychains/login.keychain-db`를 실행하고 Mac 로그인 암호를 넣는다.
- 아이폰 설정 → 일반 → VPN 및 기기 관리에서 개발자 앱을 신뢰한다.
- 프로비저닝 프로필은 7일마다 만료된다. 그때 다시 설치한다.

## 웹
배포하지 않는다. 임시 버전은 보관 레포 `HYE0NU/PQRST_web_legacy`에만 있다. 웹 대체 코드는 `legacy/web/`에 있고 배포·CI 대상이 아니다.

## Android APK
- `eas build -p android --profile preview`를 돌리면 설치 링크가 나온다. Expo 계정 로그인이 필요하고, 무료라 대기열이 있다.
- `.env`는 EAS에 올라가지 않는다. 처음 한 번 `EXPO_PUBLIC_SUPABASE_*`를 EAS 환경변수로 넣는다. 방법은 루트 `README.md`의 Android 절에 있다.
- 공유 받기
  - 다른 앱의 공유 시트(텍스트, 사진 한 장)와 텍스트 선택 메뉴 'PQRST에 저장'으로 받는다.
  - 받은 내용은 앱의 /share 화면으로 가고, 보낸 뒤 원래 앱으로 돌아간다.
  - 코드는 `modules/share-intent`, `plugins/withShareIntent.js`에 있다.
- 로컬 알림이 있다. Android 13 이상은 온보딩 알림 단계에서 권한을 요청한다.
- 로컬 빌드: JDK 17과 Android SDK(compileSdk 37)를 준비하고 `npx expo prebuild -p android` 뒤 `cd android && ./gradlew :app:assembleDebug`

## 개발용 고정 계정
시뮬레이터를 지우거나 다시 설치할 때마다 새 익명 사용자가 생기지 않게 하려고 쓴다.
1. 이메일 인증 없이 계정을 만든다. 사람마다 하나씩, 아래 둘 중 하나로 한다.
   - 레포 루트에서 `./supabase/scripts/create-dev-user.sh <이메일>`. 비밀번호는 실행 중에 묻는다. secret 키는 환경변수나 관리자 레포의 `.env.local`에서 읽는다(스크립트 주석 참고). 관리자 웹 계정이면 뒤에 `--admin`을 붙인다.
   - Supabase 대시보드 → Authentication → Users → Add user → Create new user. Auto Confirm User를 체크한다.
2. `apps/mobile/.env.local`에 넣는다. 이 파일은 커밋되지 않는다(`cp .env.local.example .env.local`).
   ```
   EXPO_PUBLIC_DEV_EMAIL=...
   EXPO_PUBLIC_DEV_PASSWORD=...
   ```
3. Metro를 다시 켠다(`npx expo start --clear` 또는 `npx expo run:ios`). 앱을 열면 그 계정으로 로그인된다. 설정 탭 '계정'의 '이메일 연결'에 그 이메일이 보이면 된다.
- 예전 익명 세션이 남아 있어도 개발 계정으로 바꿔 들어간다. 값을 빼면 다시 익명이 된다.
- EAS 빌드에는 넣지 않는다. `.env.local`은 git과 EAS 업로드에서 빠진다. 다만 로컬에서 `expo export`로 직접 배포하면 번들에 들어가니 주의한다.
