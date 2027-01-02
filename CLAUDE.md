# Pullin’ 구현 세션 안내

서비스 이름은 12/28에 PQRST(가칭)에서 Pullin’으로 정했다. 작은따옴표는 `’`(U+2019)다. 번들 ID도 `com.pullin.app`으로 바꿨다. 레포 이름, `slug`, `scheme`은 PQRST 그대로다.

외국어 학습자가 다른 앱에서 본 표현을 공유 시트로 저장하면 AI가 표현을 뽑고 FSRS로 복습시키는 앱의 MVP다. MVP 마감(2026-12-19)은 지났고, 지금은 Cycle 3(배포·지표 측정)이다. 일정은 `docs/plan.md`에 있다.

## 먼저 읽을 문서
정본은 레포 안에만 둔다.
- `docs/plan.md`: 범위, 일정, 2차 피드백 결정, 빼는 순서
- `docs/schema.md`: DB 권장안. 마이그레이션은 이 문서를 따르고, 바꾸면 같은 PR에서 문서도 고친다.
- `docs/questions.md`: 사람이 정할 것 모음. 브랜치별 항목은 `docs/questions/*.md`에 있다.

## 작업 방식
- 사람 판단이 필요한 것이 생겨도 멈추지 않는다. 합리적인 기본값으로 구현하고 질문으로 적어 둔다.
  - 브랜치마다 자기 파일 `docs/questions/<브랜치>.md`에 적는다. 파일 이름은 브랜치 이름의 `/`를 `-`로 바꾼 것이다. 규칙은 `docs/questions/README.md`에 있다.
  - 형식은 `- [ ] (날짜) [영역] 질문 — 적용한 기본값 / 영향`이다.
  - `docs/questions.md` 끝에는 덧붙이지 않는다. PR끼리 충돌한다.
  - 작업이 끝나면 새로 추가한 항목을 요약해서 보고한다.
- 되돌리기 어려운 것은 실행 전에 묻는다. 이미 머지된 마이그레이션 변경, 데이터 삭제, 비용이 드는 외부 서비스 가입이 그렇다.
- 판단 원칙
  - 애매하면 뺀다.
  - 디자인은 기본 컴포넌트로 한다. 기본 컴포넌트는 그림자, 그라데이션, 과한 애니메이션이 없는 꾸미지 않은 심플한 컴포넌트를 말한다. OS 네이티브 컨트롤만 쓰라는 뜻은 아니다. 직접 만든 납작한 토글·슬라이더도 된다.
  - 동작과 헷갈림을 위주로 본다.
  - DB 구조만 신중하게 정한다.
- 늦어지면 F3, F4, 앱 안 사진 추가, F2 순서로 뺀다. F1, F5, F6, F7, F8은 지킨다.

## Git
- 레포는 `Pulse-PQRST/PQRST`(org, public)다. 누구나 볼 수 있으니 전화번호 같은 개인정보도 넣지 않는다. 옛 주소 `HYE0NU/PQRST`는 자동으로 연결된다.
- `main`은 배포용, `develop`은 개발용(기본 브랜치)이다. 둘 다 직접 고치지 않는다.
  - 작업: `develop`에서 `feat/F1-share-text`, `fix/...` 같은 브랜치를 따고 `develop`으로 PR을 올린다.
  - 배포: `develop`에서 `main`으로 PR을 올린다. 머지하면 CI가 DB와 Edge Functions를 클라우드에 올린다. `develop`에만 있는 서버 변경은 로컬 `supabase start`로 확인한다.
  - 급한 수정: `main`에서 `hotfix/...`를 따고 `main`으로 PR을 올린다. 머지한 뒤 `develop`에도 반영한다.
- 비밀값(.env*, 키, 토큰)은 커밋하지 않는다. 먼저 `.gitignore`를 확인한다.

## 스택
- 앱: Expo(React Native), TypeScript, Expo Router. 위치는 `apps/mobile/`.
- iOS가 우선이다. 개발은 iOS 시뮬레이터에서 한다(`npx expo run:ios`). Expo Go는 공유 확장이 안 돼서 쓰지 않는다.
- 공유 시트는 시트 안에 UI가 있어야 하고, 보낸 뒤 원래 앱으로 돌아가야 한다. 그래서 앱을 여는 방식인 `expo-sharing` 대신 커스텀 뷰 확장(`expo-targets`, `apps/mobile/targets/share`)을 쓴다. Expo SDK는 58이다.
- 번들 ID: 개발 빌드는 각자 Xcode 무료 Personal Team을 쓴다. `app.config.ts`가 `APP_VARIANT` 환경변수로 접미사를 붙인다(`com.pullin.app.<이름>`). App Group도 같은 규칙이다.
- 배포: iOS는 TestFlight(유료 Apple 계정 가진 사람이 있음, `APP_VARIANT=production`), Android는 APK다. 방법은 `docs/plan.md` §9에 있다.
- 원격 푸시는 없다. 개발 빌드의 무료 계정에서는 쓸 수 없고, MVP 범위에서도 뺐다. 분석이 끝나면 홈 탭 배지로 알린다. 검토 목록은 홈 버튼으로 들어가는 화면이다. 복습 알림은 `expo-notifications`로 로컬 예약한다.
- 백엔드: Supabase(Postgres + RLS, Auth 익명 로그인, Edge Functions, Storage). 위치는 `supabase/`.
- Supabase 키는 새 키(publishable `sb_publishable_...`, secret `sb_secret_...`)를 쓴다. legacy anon, service_role 키는 쓰지 않는다. 새 키는 `apikey` 헤더로 보낸다. Edge Function은 `verify_jwt`에만 기대지 말고 코드에서 호출자를 확인한다.
- AI: Anthropic API, 모델 `claude-haiku-5-5`.
  - 추출은 effort high로 한 번 호출한다. 12/13 #28에서 medium으로 내렸다가 12/19 high로 되돌렸다. medium이 1건에 약 1초 빠를 뿐이었다.
  - 채점 보조와 첫 AI 문제 생성은 low.
  - AI 문제(c·e)는 저장 뒤 백그라운드로 만든다. analyze 출력에는 없다.
  - 프롬프트는 `supabase/functions/_shared/prompts/`에 버전을 붙여 둔다. 여러 프롬프트가 같이 쓰는 부분(`LANG_NAMES`, `Grammar`)은 `prompts/common.ts`에 있다. 지난 버전 파일은 지웠고, 기록은 git과 `captures.prompt_version`에 남는다.
- 복습: `ts-fsrs`
- 관리자 웹은 별도 개인 레포 `HYE0NU/PQRST_admin`에 있다(Next.js 16, 개인 Vercel Hobby). 이 레포에는 코드가 없다. 관리자 웹이 읽는 테이블과 view는 `docs/schema.md` §7.1에 있다. 그 목록을 바꾸는 마이그레이션은 관리자 레포도 같이 확인한다.
- UI 문구는 `apps/mobile/src/i18n/ko/<영역>.ts`에 모은다. 화면 코드에는 문구를 직접 쓰지 않고 `t.<영역>.<키>`로 꺼낸다. 여러 화면이 같이 쓰는 말은 `common.ts`에 둔다. CI의 `npm run i18n:check`가 남은 한국어 문구를 잡는다. 개발자만 보는 문구에는 `i18n-ignore`를 단다.
- Claude용 원격 MCP 서버는 `supabase/functions/mcp`에 있다. 로그인은 Supabase OAuth 2.1 서버가 하고, 동의 페이지는 `apps/oauth-consent`(정적, 따로 배포)다. 설계는 `docs/mcp.md`에 있다.
- 설치·사용 안내 웹페이지는 `apps/site`에 있다(정적, 따로 배포). iPhone 초대 신청은 `request_invite`, 문의는 `send_inquiry` RPC로 받는다.
- 사용자 웹(Expo web)은 TestFlight 배포가 끝나기 전까지만 iPhone 테스터용으로 임시 배포한다(1/3 팀 결정, `docs/web-temp-plan.md`). 아직 계획 단계다. 12월에 배포했던 옛 버전은 보관 레포 `HYE0NU/PQRST_web_legacy`에만 있다. 웹 대체 코드는 `apps/mobile/legacy/web`에 남아 있고, 되살리기 전까지 배포·CI 대상이 아니다.

## 확인
- 기능을 끝냈다고 하기 전에 시뮬레이터에서 그 흐름을 실제로 돌려 본다. 공유는 시뮬레이터의 Safari와 사진 앱에서 해 본다.
- 서버 함수는 로컬 `supabase start`나 dev 프로젝트에서 불러 보고 응답과 DB 행을 확인한다.
