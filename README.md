# Pullin’

유튜브 자막이나 기사에서 모르는 표현을 봤을 때, 그 문장을 공유 시트로 보내면 단어장에 들어가는 앱입니다. 외울 만한 표현과 뜻은 AI가 뽑고, 복습 날짜는 FSRS로 정합니다.

- 학습 언어: 영어, 스페인어, 프랑스어, 일본어, 중국어 (뜻은 한국어)
- 플랫폼: iOS, Android (개발과 확인은 iOS 먼저)
- 상태: 배포 전. 지금은 직접 빌드해서 실행
- 배포 예정: iOS는 TestFlight, Android는 APK
- 남은 일: [`docs/plan.md`](docs/plan.md) §0

## 기능

F 번호는 문서, 브랜치, 코드에서 같이 쓰는 기능 번호입니다.

- **공유로 저장 (F1, F2)**
  - 다른 앱에서 글이나 스크린샷 공유
  - 300자 이하 한 문장은 바로 전송, 두 문장 이상이거나 더 길면 보낼 문장 선택
  - Android는 글자 선택 메뉴로도 전송 가능
- **앱에서 저장**
  - 홈 입력창에 문장 붙여넣기 또는 사진 선택
- **검토 (F5)**
  - AI가 뽑은 후보 중 저장할 표현 선택, 뜻 수정
  - 후보에 없는 표현은 직접 입력
  - 자동 저장을 켜면 추천 표현은 검토 없이 저장
- **재저장 (F7)**
  - 이미 있는 표현이면 새로 만들지 않고 문맥이나 새 뜻만 추가
  - 이미 있던 뜻이면 복습 앞당김
- **퀴즈 (F6)**
  - 플래시카드, 빈칸, 작문
  - 빈칸: 규칙으로 먼저 채점, 정답과 다르면 AI가 재확인
  - 작문: AI 채점과 고칠 점 안내
  - 하루 목표를 채우면 연속학습 유지
- **복습 알림 (F8)**
  - 평소 공부하는 시간에 맞춰 하루 2~5번
  - 서버 푸시 없이 기기에서 예약
- **저장 목록과 설정 (F9)**
  - 목록: 검색, 정렬, 태그, 뜻 편집
  - 카드 연습: 플래시카드만 10장씩, 복습 일정에는 반영하지 않음
  - 설정: 난이도, 하루 문제 개수, 알림, 의견 보내기, 계정 삭제
- **온보딩 (F0)**
  - 가입 후 언어, 난이도, 관심사 선택
  - 고른 관심사에 맞춰 언어마다 기본 덱 표현 30개 제공
  - 마지막에 사용법을 따라 해 보는 튜토리얼
- **Claude 연동 (F3)**
  - Claude와 대화하다 나온 표현 저장, 오늘 복습할 카드 불러오기
  - 서버 배포 완료, 연결 테스트 남음 ([`docs/mcp.md`](docs/mcp.md))

## 구조

```
apps/mobile/            앱. Expo SDK 58, React Native, TypeScript
  src/app/              화면 (Expo Router)
  src/i18n/ko/          화면 문구
  targets/share/        iOS 공유 확장
  modules/share-intent/ Android 공유 받기
apps/oauth-consent/     Claude 연동 동의 페이지, 개인정보처리방침
supabase/
  functions/            Edge Functions. AI 프롬프트는 _shared/prompts
  migrations/           DB 마이그레이션
  live-functions.sql    지금 쓰는 DB 함수 모음 (읽기용)
  decks/                기본 덱 원본
  tests/db/             DB 테스트
  scripts/              테스트 계정, 스모크 테스트, 프롬프트 평가
docs/                   계획, DB 구조, 정할 것
```

- DB, 로그인, 이미지 저장: Supabase
- 분석, 채점: Edge Function에서 Claude Haiku 5.5(`claude-haiku-5-5`) 호출
- 관리자 웹: 별도 레포 `HYE0NU/PQRST_admin`

## 실행하기

준비물: Node.js 22, Xcode와 CocoaPods(iOS), Android Studio와 JDK 17(Android)

```bash
cd apps/mobile
npm install
cp .env.example .env
APP_VARIANT=<이름> npx expo run:ios       # Android는 run:android
```

- 백엔드는 팀 개발 서버에 바로 연결
- `APP_VARIANT`는 번들 ID 뒤에 붙는 이름. 겹치지 않게 사람마다 다르게 지정
- 공유 확장 때문에 Expo Go는 사용 불가

실기기 설치, 로컬 백엔드, APK 빌드, 테스트 계정은 [`apps/mobile/README.md`](apps/mobile/README.md)에 정리해 두었습니다.

## 기여하기

`main`은 배포용, `develop`은 개발용입니다. 둘 다 직접 푸시하지 않고, `develop`에서 딴 브랜치로 `develop`에 PR을 올립니다. 그 전에 `apps/mobile`에서 아래를 돌려 주세요.

```bash
npx tsc --noEmit
npx expo lint
npm test
npm run i18n:check
```

- 배포할 때 `develop`에서 `main`으로 PR. 머지하면 DB 마이그레이션과 Edge Functions가 개발 서버에 자동 배포
- 공개 레포이므로 `.env`, secret 키(`sb_secret_…`), 개인정보 커밋 금지

## 문서

- [`apps/mobile/README.md`](apps/mobile/README.md): 앱 실행, 빌드, 시험 방법
- [`docs/plan.md`](docs/plan.md): 범위, 일정, 지표, 배포 절차
- [`docs/schema.md`](docs/schema.md): DB 구조. 마이그레이션을 바꾸면 같은 PR에서 함께 수정
- [`docs/questions.md`](docs/questions.md): 아직 정하지 않은 항목
