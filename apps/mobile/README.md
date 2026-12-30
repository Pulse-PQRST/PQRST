# Pullin’ 앱

Expo SDK 58, React Native, Expo Router로 만든 모바일 앱입니다. 처음 실행하는 방법은 [루트 README](../../README.md#실행하기)에 있고, 여기에는 그다음에 필요한 것만 모았습니다.

- [공유 시험](#공유-시험)
- [전체 흐름 확인](#전체-흐름-확인)
- [iPhone에 설치](#iphone에-설치)
- [Android APK](#android-apk)
- [로컬 백엔드](#로컬-백엔드)
- [테스트 계정](#테스트-계정)

## 공유 시험

먼저 앱에서 가입과 온보딩을 마쳐야 공유한 글이 저장됩니다.

- 글: Safari에서 문장을 선택해 공유하고 Pullin 선택
- 사진: Mac의 이미지를 시뮬레이터에 끌어다 놓고 사진 앱에서 공유
- Android: 공유 시트 또는 글자 선택 메뉴의 'Pullin’에 저장'
- 공유 시트에 Pullin이 없으면 맨 끝 "더 보기"에서 켜기

기대 결과

- 300자 이하 한 문장: "보냈어요"가 뜨고 자동으로 닫힘
- 두 문장 이상이거나 300자 초과: 보낼 문장을 고르는 화면
- 선택한 글 없이 공유: 붙여넣기 입력창

빌드는 `npx expo run:ios`로 합니다. Xcode에서 바로 빌드하면 `APP_VARIANT`가 빠져서 공유한 글이 전송되지 않거나 예전 계정으로 갈 수 있습니다.

코드 위치

- iOS: `targets/share/`
- Android: `modules/share-intent/`, `plugins/withShareIntent.js`

## 전체 흐름 확인

1. 회원가입과 온보딩, 튜토리얼을 마치고 홈으로 이동
2. 홈 입력창이나 공유로 문장 전송. 분석이 끝나면 홈 탭에 배지 표시
3. 검토 화면에서 표현과 뜻을 골라 저장. 추천 표현과 원문 뜻만 미리 체크된 상태
4. '학습 시작'에서 플래시카드, 빈칸, 작문 풀기. 하루 목표를 채우면 연속학습 1일 증가
5. 저장 목록에서 표현을 열어 저장한 횟수 확인, 뜻 추가
6. 설정에서 알림 시간 변경. 실제 도착은 실기기에서 확인

## iPhone에 설치

무료 Apple 계정으로도 설치할 수 있습니다.

```bash
APP_VARIANT=<이름> npx expo run:ios --device <UDID> --configuration Release
```

- 서명 팀: Xcode의 Signing & Capabilities에서 앱과 공유 확장 모두 선택
- 처음 설치한 뒤: 아이폰 설정 → 일반 → VPN 및 기기 관리에서 개발자 앱 신뢰
- 무료 계정은 7일마다 만료되므로 다시 설치
- Release 빌드라 Mac을 연결하지 않아도 실행 가능

키체인 암호 창이 계속 뜨면 아래를 실행하고 Mac 로그인 암호를 입력합니다.

```bash
security set-key-partition-list -S apple-tool:,apple:,codesign: -s ~/Library/Keychains/login.keychain-db
```

## Android APK

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview
```

빌드가 끝나면 설치 링크가 나옵니다. 처음 빌드하는 사람은 먼저 두 가지를 해 둡니다.

1. `eas init`을 돌리고, 나온 `projectId`를 `app.config.ts`의 `extra.eas.projectId`에 넣어 커밋
2. `.env.example`의 두 값을 EAS에 등록. 빠뜨리면 앱이 서버에 연결되지 않음

```bash
eas env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_URL --value <값>
eas env:create --environment preview --visibility plaintext --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value <값>
```

EAS 없이 내 컴퓨터에서 빌드하려면 JDK 17과 Android SDK(compileSdk 37)를 준비합니다.

```bash
npx expo prebuild -p android
cd android && ./gradlew :app:assembleDebug
```

## 로컬 백엔드

서버 코드나 DB를 고칠 때만 필요합니다. Docker와 Supabase CLI 3.x를 준비하고 레포 루트에서 실행합니다.

```bash
cp supabase/functions/.env.example supabase/functions/.env   # ANTHROPIC_API_KEY 채우기
supabase start
./apps/mobile/scripts/write-local-env.sh                     # 앱을 로컬 서버로 연결
supabase functions serve
```

- 연결을 바꾼 뒤에는 `npx expo start -c`로 Metro 재시작
- 팀 개발 서버로 되돌리기: `apps/mobile`에서 `cp .env.example .env`
- Android 에뮬레이터: `apps/mobile/.env`의 주소를 `http://10.0.2.2:54321`로 변경
- API 키가 없으면 분석은 실패, 표현 직접 입력과 저장은 가능

## 테스트 계정

앱을 지웠다 깔아도 같은 사용자로 시험하고 싶을 때 씁니다. 레포 루트에서 만들고, 앱 처음 화면의 로그인으로 들어갑니다.

```bash
./supabase/scripts/create-dev-user.sh <이메일>
```

- 비밀번호는 실행 중에 입력, 필요한 키는 스크립트 맨 위 주석 참고
- 관리자 웹 계정은 뒤에 `--admin` 추가
- 관리자 통계에서 제외, 한 사람 하루 AI 한도 미적용
- 이미 있는 이메일이면 비밀번호와 권한만 변경
