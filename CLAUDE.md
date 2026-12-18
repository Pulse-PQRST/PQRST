# PQRST (가칭) — 구현 세션 안내

외국어 학습자가 다른 앱에서 본 표현을 공유 시트로 저장하면, AI가 표현을 뽑고 FSRS로 복습시키는 앱의 MVP. 마감 2026-12-19.

## 먼저 읽을 문서 (정본은 레포 안에만)
- `docs/plan.md` — 범위, 일정, 2차 피드백 결정, 빼는 순서
- `docs/schema.md` — DB 권장안. 마이그레이션은 이 문서를 따르고, 바꾸면 같은 PR에서 문서도 고친다
- `docs/questions.md` — 사람이 정할 것 모음 (+ 브랜치별 `docs/questions/*.md`)

## 작업 방식
- **사람 판단이 필요한 것이 생겨도 멈추지 않는다.** 합리적인 기본값으로 구현하고 `docs/questions/<브랜치 이름, / → ->.md`(브랜치마다 자기 파일, 규칙은 `docs/questions/README.md`)에 `- [ ] (날짜) [영역] 질문 — 적용한 기본값 / 영향` 형식으로 적는다. `docs/questions.md` 끝에 덧붙이지 않는다(PR끼리 충돌). 작업이 끝나면 새로 추가한 항목을 요약해서 보고한다.
- 예외: 되돌리기 어려운 것(이미 머지된 마이그레이션 변경, 데이터 삭제, 비용이 드는 외부 서비스 가입)은 실행 전에 묻는다.
- 판단 원칙: 애매하면 뺀다 / 디자인은 기본 컴포넌트 / 동작과 헷갈림 위주 / DB 구조만 신중하게.
  - '기본 컴포넌트' = 꾸미지 않은 심플한 컴포넌트(그림자·그라데이션·과한 애니메이션 없이). OS 네이티브 컨트롤만 쓰라는 뜻은 아님 — 직접 만든 납작한 토글·슬라이더도 됨 (12/18)
- 늦어지면 빼는 순서: F3 → F4 → 앱 안 사진 추가 → F2. F1 → F5 → F6 → F7 → F8은 지킨다.

## Git
- 레포: `Pulse-PQRST/PQRST` (org, private. 12/15 `HYE0NU/PQRST`에서 이전 — 옛 주소는 자동 연결)
- `main` 직접 수정 금지. 브랜치 `feat/F1-share-text`, `fix/...` → PR.
- 비밀값(.env*, 키, 토큰)은 커밋하지 않는다. `.gitignore` 먼저 확인.

## 스택
- 앱: Expo (React Native) + TypeScript + Expo Router, `apps/mobile/`
- **iOS 우선.** 개발은 iOS 시뮬레이터(`npx expo run:ios`). Expo Go는 공유 확장이 안 되므로 쓰지 않는다.
- 공유 시트: 시트 안 UI + 전송 후 원래 앱 복귀가 필요 → `expo-sharing`(앱을 여는 방식) 말고 커스텀 뷰 확장(`expo-share-extension` 또는 `expo-targets`). Expo SDK 호환을 먼저 확인하고 안 되면 SDK 57 고정.
- 번들 ID: 유료 Apple 계정 없음(Xcode 무료 Personal Team). `app.config.ts`에서 `APP_VARIANT` 환경변수로 접미사(`com.pqrst.app.<이름>`, App Group도 동일).
- 원격 푸시 없음(iOS 무료 계정). 분석 완료는 홈 탭 배지로(검토 목록은 홈 버튼으로 들어가는 화면). 복습 알림은 `expo-notifications` 로컬 예약.
- 백엔드: Supabase (Postgres + RLS, Auth 익명 로그인, Edge Functions, Storage), `supabase/`
- Supabase 키: 새 키(publishable `sb_publishable_...` / secret `sb_secret_...`)를 쓴다. legacy anon·service_role 키는 쓰지 않는다. 새 키는 `apikey` 헤더로 보내고, Edge Function은 `verify_jwt`에만 기대지 말고 코드에서 호출자를 확인한다.
- AI: Anthropic API, 모델 `claude-haiku-5-5`. 추출은 effort medium 1회 호출(12/13 #28, 원래 high — 품질이 떨어지면 되돌림), 채점 보조·첫 AI 문제 생성은 low. AI 문제(c·e)는 저장 뒤 백그라운드로 만든다(analyze 출력에 없음). 프롬프트는 `supabase/functions/_shared/prompts/`에 버전과 함께.
- 복습: `ts-fsrs`
- 관리자 웹: **별도 개인 레포 `HYE0NU/PQRST_admin`** (Next.js 16, 개인 Vercel Hobby, 12/15 분리). 이 레포에는 코드가 없다. 읽는 테이블·view는 `docs/schema.md` §7.1 — 그 목록을 바꾸는 마이그레이션은 관리자 레포도 같이 확인
- 사용자 웹(Expo web): 12/15 배포 중단. 임시 버전은 `HYE0NU/PQRST_web_legacy`(보관)에만. `*.web.tsx` 대체 코드는 남아 있지만 배포·CI 대상 아님

## 확인
- 기능을 끝냈다고 하기 전에 시뮬레이터에서 해당 흐름을 실제로 돌려본다 (공유는 시뮬레이터 Safari·사진 앱에서).
- 서버 함수는 로컬 `supabase start` 또는 dev 프로젝트에서 호출해 응답과 DB 행을 확인한다.
