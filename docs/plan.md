# MVP 개발·배포 계획 (가칭 PQRST / jupjup)

- 마감: **2026-12-19 (토)** · 마지막 정리: 12/14 밤 (PR #8 CI 고침 · PR #9 UI 검토 22건 + 시뮬레이터 버그 3건, 둘 다 머지 전)
- 이 파일이 계획의 정본. 데이터 구조는 `docs/schema.md`, 사람이 정할 것은 `docs/questions.md`
- 노션 명세(데이터·기능·디자인)는 `docs/notion/`에서 만들어 올림. 내용이 다르면 이 레포 문서가 맞음

### 판단 원칙
1. 애매하면 뺀다 — 공유 → 저장 → 복습이 돌아가면 나머지는 제외
2. 디자인은 최소로 — 기본 컴포넌트와 OS 기본 동작
3. "예쁜가"보다 "동작하는가, 헷갈리지 않는가"
4. 화면·문구는 가볍게, **DB 구조와 데이터 수집만 신중하게**

---

## 0. 지금 상태 (12/13 밤)

코드는 Must 범위 전부와 관리자 웹, 사용자 배포(웹·Android) 준비까지 들어가 있음. **남은 건 확인·배포·QA.** 12/14 PR #5(`feat/web-deploy`) main 머지 → Vercel 운영 배포: 사용자 웹 **https://pqrst-mobile.vercel.app** (Vercel 프로젝트 이름은 `pqrst-web`, 주소는 옛 이름 그대로), 관리자 웹 `pqrst-admin`.
**12/15 레포 정리**: 본체는 org `Pulse-PQRST/PQRST`로 이전, 관리자 웹은 개인 레포 `HYE0NU/PQRST_admin`으로 분리(개인 Vercel Hobby가 org private 레포를 Git 연동으로 배포 못 함). 사용자 웹은 임시 버전이라 배포 중단, `HYE0NU/PQRST_web_legacy`(보관)에만 남김.

| 영역 | 상태 |
| --- | --- |
| DB | 마이그레이션 6개(v1 · RPC v1 · v2 · v3 · admin view · 트리거 권한 회수). 로컬 DB 테스트 162개 통과. **클라우드 적용 완료**, 스키마 지문이 로컬과 같음 |
| Edge Functions | `capture`·`analyze`·`confirm`·`grade`·`define` + 공통 CORS(`_shared/cors.ts`, 12/13 밤). deno 테스트 67개 통과. 클라우드는 12/13 17:08 배포본 = CORS 전 커밋과 같음(배포 파일 대조), 18:07 실제 캡처 분석 성공(`llm_calls` analyze ok). **CORS 들어간 버전은 재배포 필요** |
| 앱 (Expo SDK 58) | F0·F1·F2·F5~F9 + 앱 안 추가 + 3차 피드백 29건. `tsc`·lint·`npm test` 19개·iOS JS 번들 통과. **시뮬레이터 확인 전** |
| 관리자 웹 (12/15부터 `HYE0NU/PQRST_admin`) | Next.js 16, 로그인·지표 8묶음·사용자·캡처 열람·LLM 비용 + 오늘 요약 '플랫폼별' 표(12/13 밤). build 통과. **Vercel 연결 전** |
| 사용자 배포 (웹·Android APK) | §11 코드 준비 끝(`feat/web-deploy`): CORS·웹 대체 부품·`platform` 이벤트·`vercel.json`·PWA·CI 웹 번들·EAS `preview`. 웹 번들을 가짜 Supabase로 띄워 온보딩·홈·저장 목록·설정 확인, iOS JS 번들 그대로. **남은 것: 함수 재배포 → Vercel 연결 → 실제 URL 확인 → APK 빌드** |
| 안 함 (Should) | F3 JSON 가져오기, F4 즉석 질문, Android 분석 완료 푸시, 관리자 실패 캡처 다시 시도 |

### 바로 할 일 (순서대로)
- [x] 함수 재배포 — 12/13 17:08 클라우드 배포 확인(배포 파일 = 커밋), 18:07 캡처 분석 성공
- [x] CORS 버전 함수 재배포 — 12/14 19:58 클라우드 반영 확인(함수 5개 v5·define v2, `withCors` 들어감), **12/14 원격 스모크 전체 PASS**(`SMOKE_EXPECT_LLM=1`). 원격 스모크는 `set -a; source apps/mobile/.env; set +a` 뒤 `SUPABASE_URL=$EXPO_PUBLIC_SUPABASE_URL SUPABASE_PUBLISHABLE_KEY=$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` 를 붙여서 (안 주면 로컬 `supabase status`를 읽음) — 재배포는 Mac에서 `supabase functions deploy --project-ref ckddkgjnajlcccfidyok --use-api` → `SMOKE_EXPECT_LLM=1 ./supabase/scripts/smoke-capture.sh`
- [x] (12/14) 앱 다시 빌드 (`APP_VARIANT=hyeonu npx expo run:ios`, `fix/ui-review`, iPhone 18 Pro Max · iOS 27.2) — 경고 2개, 빌드 성공
- [~] (12/14) 시뮬레이터 한 바퀴 (개발 계정, Claude가 화면 제어로) — 온보딩 0-1~0-5(새 0-3 문구·SaveGuide) → 처음 쓰는 사람 홈·저장하는 법 시트 → 앱 안 문장 저장(분석 5초) → 앱 안 사진(썸네일 → 보내기) → 검토(실패 항목 원문·스크린샷 전체 화면·삭제 확인 취소) → 3개 고르기 저장 → 퀴즈(나가기 확인 '계속 풀기', '어려움'은 틀린 문제에서 빠짐, '한 세트 더' 숨김) → 홈 연속 1일 → 저장 목록 정렬 메뉴 바깥 닫기 → 설정 → 다크 모드. **사진 앱 → 공유 → jupjup(share_image) 업로드·분석 확인**
  - **고친 버그 3개 (PR #9)**: ① 앱·공유 확장 사진 업로드가 전부 실패 — expo/fetch가 RN식 `{uri}` FormData 파트를 못 보냄('Unsupported FormDataPart') → `name·type·bytes()` 파트 ② 공유 확장이 공유 내용을 못 읽음 — iOS 27에서 `getSharedData()`가 null → 뷰 컨트롤러 initialProperties 사용 ③ 온보딩 직후 홈 첫 불러오기 안 됨
  - **12/14 밤 OCR 확인 (시뮬레이터, 영어 긴 지문 사진 1장)**: ① 홈 사진 버튼(`in_app_image`) — 업로드 → `done`, 분석 9.2초(LLM), 문맥 문장·한국어 번역 정확, 표현 2개 ② 사진 앱 → 공유 → PQRST(`share_image`) — 시트가 열렸다 자동으로 닫히고 업로드 → `done`, 분석 7.8초, 같은 문맥·번역, 표현 1개. 둘 다 `captures`·`candidates` 행 확인. 메모: 긴 지문에서 문장 1개만 쓰고 표현 1~2개만 뽑음, `a hope of` 같은 문장 조각이 후보로 나옴(프롬프트 개선 때 같이 봄). 확인 중 공유 확장이 빈 화면으로 뜬 건 `base64.ts`가 지워진 채 Metro가 번들을 못 만든 탓(파일 복원 뒤 정상) — 코드 버그 아님
  - **12/14 밤 시뮬레이터 추가 확인 (버그 없음)**: 검토 목록 밀어서 삭제 → '삭제했어요 · 되돌리기'(3초 안에 누르면 `dismissed_at`이 다시 null), 스크린샷 크게 보기(전체 화면·닫기), 설정 출제량 슬라이더(20→30 `profiles.quiz_size` 저장 → 20으로 되돌림), 학습 언어 시트(바깥 탭으로 닫힘), 알림 시간 시트('+ 시간 추가'로 매일 8:00 PM 추가·− 로 삭제, `notification_settings.times` 반영). 확인 중 앱에 'Failed to compile'(base64 파일 없음)이 떠 있던 건 pull 때 파일이 지워졌던 탓, Metro에서 `r`로 새로 불러오니 정상
  - **12/14 밤 사용자 손 확인**: Safari 문장 길게 눌러 선택 → 공유(F1 텍스트) 정상, 설정 학습 언어 순서 끌기 정상. **남은 확인**: 스크린샷 핀치 확대(화면 제어로 핀치 불가), 큰 글자에서 공유 시트, 알림 시간 휠로 시간 바꾸기, **알림 실제 도착 — 시뮬레이터에선 확인이 안 됨 → 실기기에서 확인**(`notifications` 예약은 설정 저장까지만 확인)
- [ ] 시뮬레이터에서 볼 화면: 설정(슬라이더·언어 순서·레벨 시트·알림 시간 휠), 0-2 언어별, 5-4 뜻 자동 채움, 검토 연필, 6-5 간격, 공유 시트 1-3, 플래시카드 예문·읽기, 토스트 위치, 홈 끝 스크롤, 라이트·다크
- [x] (12/14) 클라우드 대시보드 → Data API → Exposed schemas에 `admin` 추가
- [x] (12/14) 브랜치 푸시·PR (`feat/feedback-3`, `feat/web-deploy`) — Vercel은 GitHub에서 가져가므로 푸시가 먼저
- [x] (12/14) Vercel 프로젝트(Root `apps/web`) + env 3개, 관리자 계정에 `app_metadata.role = 'admin'` (`apps/web/README.md`)
- [ ] GitHub 변수 `SUPABASE_PROJECT_REF`·`SUPABASE_PUBLISHABLE_KEY`, 비밀 `SUPABASE_ACCESS_TOKEN`·`SUPABASE_DB_PASSWORD` → CI 첫 실행 통과
- [ ] 추출 품질(H2) — **12/14 결정: 추출 기능은 지금 구현으로 두고, 프롬프트 개선은 추후(팀원 담당)**. 팀원 평가 문장 30개 + ja·zh 몇 개, `questions.md`의 품질 문제 4건과 같이. effort medium으로 품질이 떨어지면 high로 되돌림. 목표: 문장 하나 5초 이하(`llm_calls.latency_ms`)
- [x] (12/15) 실기기 설치 — **App Group이 무료 Personal Team 서명에서 됨** (iPhone 16 Pro, `APP_VARIANT=hyeonu npx expo run:ios --device <UDID> --configuration Release` — Release라 Mac·Metro 없이 동작, 프로필 만료 12/22). 처음 한 번: ⓪ `apps/mobile/.env.local`에 `APPLE_TEAM_ID=<Personal Team ID>`(없으면 prebuild 뒤 서명 팀이 빠짐) ① 빌드 중 키체인 암호 창이 프레임워크마다 뜨면 터미널에서 `security set-key-partition-list -S apple-tool:,apple:,codesign: -s ~/Library/Keychains/login.keychain-db`(Mac 로그인 암호) ② 아이폰 설정 → 일반 → VPN 및 기기 관리 → 개발자 앱 신뢰
  - 사용자 손 확인: Safari 문장 공유 ✅, 사진 앱 스크린샷 공유 ✅, 인스타 DM·유튜브 링크 공유는 미구현(정상)
  - **고친 것 (`fix/device-qa`)**: 알림이 안 옴(권한을 한 번도 안 물음 — 이미 온보딩한 계정·새 기기) · 알림 시간 휠이 멈추면 바로 닫힘(행 key가 시간 값이라 다시 그려짐) · 홈 '전체 보기'가 탭 막대에 가려짐(헤더가 첫 자식이라 react-native-screens가 ScrollView inset을 못 켬 — 저장 목록·설정도 같은 구조라 같이) · 뜻 추가 시트 아래 키보드 둥근 모서리 틈으로 뒤가 비침 · 학습 언어 체크가 오른쪽에서 안 눌림(핸들 hitSlop, 안 고른 줄 빈칸) · 문구(PQRST 이름, '21시에' 빼기, 자동 시간은 값만, 학습 언어 안내, '어구', 뜻 추가 안내) · 편집에 '+ 뜻 추가' · 퀴즈 결과 '틀린 문제'를 한 줄 이어쓰기 → 표현+유형 태그 / 뜻 / '내 답·정답·피드백' 라벨 칸으로 (12/15 1차 설치)
  - **12/15 2차**: 뜻 추가를 RN 시트 → 편집과 같은 시스템 모달(`expression/[id]/add-sense`, 키보드와 따로 놀던 것·못 끄는 손잡이) · 모든 시트 손잡이 빼고 시트 안 autoFocus는 시트가 다 올라온 뒤 · 설정 '복습 알림' 아래 지금 상태(꺼짐/하루 N번/아이폰 설정에서 꺼짐) · '출제량' → '하루 문제 개수' · 홈 덩어리 간격 16 → 32 · **홈 화면 이름 `PQRST`(접미사 없음, 번들 ID만 사람별)** · **앱 아이콘 흰 바탕 검은 따옴표**(후보 4개 중 선택, `scripts/render-icon.swift`, iOS·Android·웹·시작 화면) — 이름이 바뀌어 `ios/` 프로젝트가 `PQRST.xcodeproj`로 새로 생김(prebuild)
  - 남은 실기기 확인: 알림 실제 도착, 스크린샷 핀치 확대, 큰 글자에서 공유 시트, 공유 확장 메모리(큰 사진)
- [x] ~~팀 공지: 앱 삭제 금지~~ — 12/14 개발용 고정 계정(이메일)이 생겨서 앱을 지워도 기록이 남음. 팀원은 각자 계정만 만들면 됨(아래 '개발용 고정 계정')
- [ ] `questions.md` 열린 항목 답 (없으면 적힌 기본값대로)
- [x] (12/14) UI 검토 22건 반영 (`fix/ui-review`) — 퀴즈(나가기 확인·작문 채점 실패 문구·'어려움'은 정답·'한 세트 더'는 남은 문제 있을 때만·'아쉬워요'), 홈(freeze 칩 빼기·처음 쓰는 사람 안내+저장하는 법 시트·사진 썸네일 뒤 보내기), 검토(실패 항목 원문·삭제 되돌리기 3초·표현 고르기 삭제 확인·스크린샷 확대·실패 화면 저장 오류), 저장 목록(홈 언어 따라감·정렬 메뉴 바깥 닫기·'많이 저장한 순'·'예문 없음'·9-4 '+ 뜻 추가' 빼기), 문구(0-3·'가칭'·'◍'), 공유 시트 글자 최대 1.3배. **웹 버그 2개 같이**: 사진 추가가 `[object Object]`로 가던 것(브라우저 FormData에 Blob), `Alert.alert`가 웹에서 안 떠서 표현 삭제가 안 되던 것(`lib/ask.ts`). tsc·lint·test 19·iOS·웹 번들 통과, 웹 내보내기를 가짜 Supabase로 띄워 Chrome(모바일 크기)에서 확인. **시뮬레이터 확인 전**
- [x] (12/14) Supabase Auth 익명 로그인 IP당 한도 30 → **150/h** (청중 40명 이내 + 스모크·재시도 여유). 나머지 한도는 기본값. 발표 뒤 30으로 되돌려도 됨
- [x] (12/14) 사용자 웹 운영 주소 한 바퀴 (데스크톱 Chrome, 실제 Supabase): 온보딩(es·중급) → 홈 문장 붙여넣기 → `/capture` 202 → 분석 4.9초 `done`·자동 저장 → 퀴즈 플래시카드 → `/grade`(rating 2·self) → 결과. 콘솔 에러 0(경고: expo-notifications 웹 푸시 토큰·useNativeDriver, 무해), 앱 이벤트 `platform=web`
- [ ] 휴대폰 브라우저(iPhone Safari·Android Chrome)·홈 화면 추가 확인 — **12/14 결정: 웹은 사진 추가를 목표에서 뺌**(텍스트 붙여넣기만 확인). 모바일(iOS 앱) 동작이 먼저
- [ ] Android APK (§11.2) — **12/14 결정: 버그 정리 + iOS 앱 확인이 끝난 뒤에**
- [ ] **개발용 고정 계정** (12/14 코드, `feat/dev-test-account`) — 시뮬레이터를 다시 깔거나 바꿔도 같은 사용자·기록이 남게. 사람마다 `./supabase/scripts/create-dev-user.sh <이메일>`(이메일 인증 없이, Admin API `email_confirm: true`, 관리자는 `--admin`) 또는 대시보드 Add user(Auto Confirm)로 계정을 만들고 `apps/mobile/.env.local`에 `EXPO_PUBLIC_DEV_EMAIL`·`EXPO_PUBLIC_DEV_PASSWORD` → 앱을 다시 열면 그 계정으로 들어감. 배포본(웹·APK)은 익명 그대로, 웹은 계속 누구나 쓸 수 있게 열어둠(12/14 결정, 통계에서 빼는 사용자 없음). 스모크는 매번 새 익명 사용자 + `user_metadata.smoke=true`
- [x] (12/14) **익명 계정은 온보딩 0-1 '다음'에서 만들기** (`feat/deferred-anon-login`) — 익명 사용자가 계속 늘던 원인: Vercel 미리보기 배포마다 헤드리스 Chrome(AWS us-west-1)이 페이지를 열고, 열자마자 `signInAnonymously()`가 돌아 배포 하나에 빈 계정 1~2개(+ 처음 연 브라우저·스모크). 이제 세션이 없으면 `status: 'none'` → 계정 없이 0-1(`OnboardingStart`)을 그리고 '다음'에서 `start()`. 웹·iOS·Android 같은 규칙, 개발 계정은 그대로. tsc·lint·test 21·iOS·웹 번들, 웹 내보내기를 가짜 Supabase로 Playwright: 열었을 때 auth 호출 0 → '다음'에 signup 1번 → 0-2(고른 언어 유지) → 다시 열면 signup 없음. **시뮬레이터 확인 전**. 지표 뜻 변화는 `questions.md` 12/14 '익명 계정' 묶음. 남은 빈 계정은 현우가 직접 정리
- [x] (12/14) CI `supabase` 잡 고치기 — PR #8: 새 마이그레이션 `20261214130000_evaluate_level_no_temp.sql`(임시 테이블 → CTE, 옛 함수와 무작위 200건 결과 같음), CI 전 잡 통과(lint → DB 테스트 → 스모크). **머지 뒤 Mac에서 `supabase db push`로 클라우드 반영**. 원래 증상: 12/13 오후부터 main에서도 실패. `db lint`가 `evaluate_level`의 임시 테이블 `pg_temp._graded`를 없는 테이블로 봄(plpgsql_check 오탐) → 뒤의 DB 테스트·스모크가 CI에서 안 돎. 새 마이그레이션으로 함수에서 임시 테이블을 빼거나(CTE) lint pragma

### 클라우드
- Supabase `ckddkgjnajlcccfidyok` (서울, Postgres 17). 익명 로그인 켬. `apps/mobile/.env`가 이 프로젝트를 가리킴
- 12/13 17시 학습 데이터 비움(captures·expressions·세션·채점). profiles·capture_tokens·events·llm_calls는 남김
- `ANTHROPIC_API_KEY`는 프로젝트 Secrets에만 (로컬 `supabase/functions/.env`는 로컬 serve 전용)

---

## 1. 진행 순서

날짜는 따로 정하지 않고 앞 단계가 끝나면 바로 다음으로.

| 순서 | 작업 | 상태 |
| --- | --- | --- |
| 1~5 | 뼈대·DB·공유 확장·analyze·검토·퀴즈·알림·목록·설정·온보딩 | ✅ 코드 |
| 6 | 3차 피드백 (§8) + 분석 출력·언어별 처리 (§9) | ✅ 코드 · ✅ 클라우드 DB · ✅ 함수 배포 |
| 7 | 관리자 웹 (§7) | ✅ 코드 · ✅ Vercel(12/14, `pqrst-admin`) · 12/15 별도 레포 `HYE0NU/PQRST_admin` |
| 8 | **기능 동결** → 시뮬레이터·실기기 QA, 버그 수정 | 지금 여기 |
| 9 | **사용자 배포** — 웹(Vercel) → Android APK (§11) | ~~웹 운영 배포(12/14)~~ 12/15 중단(legacy 레포) · ⏳ APK |
| 10 | 마무리, 발표 준비, 제출 | |

- 관리자 웹은 앱 사용자 기능이 아니라 기능 동결 대상 밖
- 사용자 배포(§11)는 새 기능이 아니라 같은 화면을 웹·Android에서 돌게 하는 작업 → 기능 동결 뒤에 하되 **iOS 동작은 바꾸지 않는 범위**에서
- 늦어지면 빼는 순서: F3 → F4 → 앱 안 사진 추가 → F2. F1 → F5 → F6 → F7 → F8은 끝까지 지킴
- Claude Code effort: 기본 medium. 마이그레이션·RLS·공유 확장·프롬프트·채점은 high

---

## 2. 범위

| 우선 | 흐름 | MVP 버전 |
| --- | --- | --- |
| Must | F0 온보딩 | 0-1 학습 언어(여러 개) → 0-2 레벨(언어마다 한 화면, '잘 모르겠어요'는 A1 + 자동 레벨) → 0-3 자동 저장 → 0-4 알림 → 0-5 공유 방법 |
| Must | F1 텍스트 공유 | 1문장·300자 이하면 바로 전송. 2문장 이상이거나 300자 초과면 1-3 문장 고르기, '직접 고치기' → 1-3b. 전송 후 "보냈어요" 자동 닫힘 |
| Must | F2 스크린샷 공유 | OS 크롭·마크업(선택) → 공유 → 바로 전송. 이미지 통째로 분석 ('문질러 선택' 없음) |
| Must | 앱 안 추가 | 홈 입력칸에 문장 붙여넣기 + 사진 추가 → 같은 `/capture` |
| Must | F5 검토 | 분석 중·완료·실패·중복 상태, 실패는 "다시 시도". 원문 뜻만 기본 체크, 쉬운 단어 접기, 뜻 글자 수정, 5-4 직접 입력(AI가 뜻 채움) |
| Must | F6 오늘의 퀴즈 | 플래시카드·빈칸·작문. 정답/오답 2단계(악센트·띄어쓰기·가나·병음 성조 차이는 정답 + 올바른 표기). 결과 "오늘 본 표현 N개 · 만든 문장 N개" |
| Must | F7 재저장 | 7-2 팝업 하나: "이미 저장된 표현이에요." / "새 뜻이 추가됐어요", 버튼 '확인'. 문맥 추가·Again은 서버가 처리 |
| Must | F8 복습 알림 | 로컬 알림. 자동(최근 공부 시간대) + 직접 추가 시간 최대 5개, 21시 재촉, '알림 받지 않을 시간'은 따로 켜는 설정 |
| Must | F9 저장 목록·설정 | 목록·정렬·표현 상세·뜻 편집·뜻 추가. 설정은 계정(DB)에 저장: 학습 언어 순서, 언어별 레벨, 출제량 5~30, 알림 |
| Must (내부) | 관리자 웹 | 지표 대시보드·사용자·캡처 원문·LLM 비용 (§7) |
| Must (배포) | 사용자 배포 | 같은 Expo 코드를 **웹(Vercel)** 으로 + Android APK. 웹·Android는 공유 시트·로컬 알림 제외 (§11) |
| Should | F4 즉석 질문, F3 JSON 가져오기, Android 분석 완료 푸시, PWA 공유 대상(Android Chrome) | 안 함 |
| 제외 | 오늘의 추천 탭, 홈 위젯, Voice to text, 새 콘텐츠 추천, MCP 연동, 햄버거 메뉴, 6-5 플래시카드 평가 고치기, Android 공유 시트(투명 Activity), TestFlight | |

F 번호는 Notion User Flow 묶음 순서라 사용 순서와 다르지만 Figma·브랜치·코드가 모두 이 번호를 써서 그대로 둠. 사용 순서: F0 → F1·F2·앱 안 추가 → F5 → F7 → F6 → F8 → F9.

지원 언어: 영어·스페인어·일본어·중국어. 모국어(뜻 풀이)는 한국어.

---

## 3. 아키텍처

```
[다른 앱] ─공유→ [iOS Share Extension]
                     │ POST /capture  (capture token)
[앱 안 사진·텍스트] ─┘ POST /capture  (로그인 세션)   ← iOS 앱 · 웹(브라우저) · Android APK
                     ▼
           [capture] → 202 즉시 응답 → 시트 닫힘
                     │ 백그라운드
                     ▼
           [analyze] Haiku 5.5 effort medium 1회 (+ 뜻 매칭 보조 low)
             입력: 원문/이미지 + 그 언어 레벨 + 겹치는 기존 뜻 목록
             출력: 문맥 목록, 후보 표현, 뜻(기존 뜻 ID 또는 새 뜻), 난이도·문법·읽기
                     │
       중복 뜻 → 재저장(Again) · 자동 저장 켬 → 저장 · 끔 → 검토 목록 + 홈 배지
                     ▼
           [confirm] 저장 → 바로 만드는 문제(a·b·d) → 백그라운드 AI 문제(c·e) Haiku low
                     ▼
           [Postgres + RLS] ← 앱(Expo Router, supabase-js) — iOS · 웹 · Android 같은 코드
                            ← 관리자 웹(Next.js on Vercel, admin view)
```

| 함수 | 역할 |
| --- | --- |
| `capture` | 텍스트(≤300자)·이미지 받기 → `captures` → 202 → 백그라운드 analyze |
| `analyze` | 추출·뜻 매칭, 중복 재저장·자동 저장. `/analyze` retry |
| `confirm` | 검토 확정 → `apply_confirm` RPC → 첫 AI 문제 백그라운드 |
| `grade` | 규칙 채점 → 실패 시 Haiku low(작문 피드백 같이), FSRS 계산, 다음 AI 문제 백그라운드 |
| `define` | 5-4 직접 입력한 표현의 뜻 1개 생성 (Haiku low) |

- 모든 LLM 호출은 `_shared/llm.ts` 한 곳 → `llm_calls`에 토큰·비용 기록, 하루 예산 상한(`app_settings.llm_daily_budget_usd`, 기본 $1)을 넘으면 호출 안 함
- FSRS는 서버가 계산(ts-fsrs **5.4 고정**). 앱은 카드·채점 기록을 직접 못 씀
- 쓰기 규칙: 읽기는 RLS, 쓰기는 Edge Function(service_role)·security definer RPC. 앱이 직접 쓰는 건 칸 단위로만 허용 (`schema.md` §5)
- 인증: 앱은 Supabase 익명 로그인. 공유 확장은 기기별 capture token(DB엔 해시만). 모든 호출에 `apikey: <publishable>`
- 브라우저 호출: 함수 5개 모두 `withCors`(`_shared/cors.ts`) — OPTIONS 204, Allow-Origin `*` (§11.1)

### 백엔드 위치 (12/13 결정)
| 부분 | 위치 | 이유 |
| --- | --- | --- |
| 사용자 요청 함수 | Supabase Edge Functions | 짧은 요청 + LLM 대기라 무료 한계(CPU 2초·150초)에 안 닿음. DB·Auth·Storage와 한곳 |
| 앱 | Expo (React Native) | 공유 확장·로컬 알림이 네이티브 |
| 사용자 웹 | **같은 Expo 코드를 웹으로 내보내 Vercel에** (§11) | 12/13 저녁 변경: 예전 계획(Next.js로 따로)보다 화면 코드가 하나라 MVP 안에 가능. 공유·알림만 빠짐 |
| 관리자 웹 | Next.js on Vercel, 화면만 | 같은 API·DB view를 읽음. 백엔드를 나누지 않음 |
| 무거운 미디어 처리 (하게 되면) | 별도 서버 또는 외부 API | 무료 함수 한계를 넘음 |

옮기기 쉽게: 비즈니스 로직은 `_shared/` 순수 함수, Supabase에 묶인 코드는 각 함수 `index.ts`·`deps.ts`에만, 집계는 DB view·RPC로.

---

## 4. 역할

| 사람 | 역할 |
| --- | --- |
| 정현우 (Mac) | 구현 대부분 (Claude Code). PR 셀프 머지 전 팀원 한 명이 훑어보기 |
| Mac 팀원 | 시뮬레이터 QA, 화면·문구 검토, 실기기 확인 |
| Windows 팀원 | 추출 평가 세트(H2) 30문장 + 기대 결과, Supabase 대시보드로 데이터 확인. 웹 배포 뒤 웹(Chrome)·Android QA |

---

## 5. 레포·배포

```
PQRST/
├─ apps/mobile/   # Expo Router 앱 + 공유 확장 타깃(targets/share) — iOS · Android APK (웹은 12/15 배포 중단)
│                 # 관리자 웹은 별도 개인 레포 HYE0NU/PQRST_admin (Vercel)
├─ supabase/      # config.jsonc, migrations, functions, tests/db, scripts
├─ docs/          # plan.md, schema.md, questions.md, design/, notion/
└─ .github/workflows/ci.yml
```
- PR 기반, `main` 직접 수정 금지. 브랜치 `feat/…`·`fix/…`
- env는 배포 대상별: `supabase/functions/.env`(로컬 비밀값) · `apps/mobile/.env`(`EXPO_PUBLIC_*`만) · 관리자 레포 `.env.local` + Vercel. 비밀값과 공개값을 섞지 않음
- CI: functions · supabase(로컬 스택에서 DB 테스트 + 스모크) · app(타입·린트·테스트·iOS 번들·**웹 번들**) · web · deploy(`main` → `db push` + `functions deploy`)
- Supabase CLI 3.x는 설정 파일이 `supabase/config.jsonc`. 모든 함수 `verify_jwt=false`, 호출자는 코드에서 확인

### iPhone 우선 (유료 Apple 계정 없음)
- 개발은 iOS 시뮬레이터(`npx expo run:ios`). Expo Go는 공유 확장이 안 돼서 안 씀
- 시뮬레이터로 안 되는 것: 공유 확장 메모리 한도·속도, 실제 앱(인스타·유튜브)에서 공유 → 실기기에서 한 번 확인
- 무료 Personal Team: 번들 ID·App Group에 `APP_VARIANT` 접미사(`com.pqrst.app.<이름>`), 7일마다 재설치, 원격 푸시 불가(분석 완료는 홈 탭 배지)
- 외부 사람 iPhone엔 설치 불가 → H1(공유) 검증은 팀원 iPhone 2대 기록 중심. 외부 사람은 **웹 URL·Android APK**로 (§11)

---

## 6. 가설 지표

| 가설 | 지표 | 이벤트·데이터 |
| --- | --- | --- |
| H1 공유가 편한가 | 공유 → 전송 완료율, 1-3 취소율·고른 문장 수, 300자 초과 뒤 이탈, 전송 뒤 앱 연 비율 | `share_opened`·`share_selection`·`share_over_limit`·`share_sent`·`share_cancelled`·`app_opened` |
| H2 추출이 맞는가 | 수정 없이 확정한 비율, 뜻 수정·직접 입력·뜻 추가 비율 | `review_confirmed`, `sense_edited`, `candidates.edited·origin` |
| H3 LLM 연동 | 사용자당 JSON 가져오기 수 | `llm_import` (F3 안 해서 없음) |
| H4 복습이 이어지나 | D1·D3·D7 퀴즈 완료율, 재저장 비율 | `quiz_completed`, `resave_detected`, `review_logs` |

보는 곳: 관리자 웹(§7). 그 전엔 Supabase 대시보드. 웹·Android 배포 뒤엔 플랫폼별로 나눠 봄 (§11.1 `platform` — 12/13 밤부터 앱 이벤트에 `props.platform`, 관리자 웹 오늘 요약에 '플랫폼별' 표).

---

## 7. 관리자 웹 · 운영 지표 · LLM 비용

| 항목 | 결정 |
| --- | --- |
| 위치 | 별도 개인 레포 `HYE0NU/PQRST_admin`, 개인 Vercel Hobby (12/15 분리 — Hobby는 org private 레포를 Git 연동으로 배포 못 함). 읽는 테이블·view는 `schema.md` §7.1 |
| 인증 | Supabase 이메일 로그인 + `app_metadata.role = 'admin'`, 아니면 403 |
| 데이터 | 서버에서만 secret 키로 `admin` 스키마 view 23개를 읽음(12/15 v2: 통계 제외·H4 퀴즈 잔존·저장·설정 변경). secret 키는 브라우저 번들 금지 |
| 페이지 | `/` 오늘 요약(+ 확인 필요 알림·플랫폼별) · `/metrics/{growth,onboarding,capture,analysis,review,learning,notifications,content}`(`?days=7·30·90·all`) · `/users`(검색·정렬·필터) · `/captures` · `/costs`(+가격표) · `/settings` |
| 관리자가 바꾸는 것 | `/settings`: 통계 제외(개발 계정 켬/끔, 사용자별 — 사용자 상세에서도) · 적응형 레벨 수치(`adaptive_level`) · 하루 상한·환율. 모두 `app_settings` |
| 비용 | 학교 Anthropic Console을 못 봐서 `llm_calls`에 직접 기록, USD·KRW, 하루 상한·환율은 `/costs`에서 설정 |
| 개인정보 | MVP 기간엔 원문 열람 검토 안 함. 정식 서비스 전 D8·D9와 같이 재검토 |
| 시각화 | Recharts (BI 도구 안 씀) |

지표 묶음: 성장·활성 / 온보딩 퍼널 / 입력(H1) / 분석 품질·시간 / 검토(H2) / 학습(H4) / 알림 / 콘텐츠(레벨 대비 난이도·인기 표현·자동 레벨 변경) / 비용 / 사용자 타임라인. view 목록은 `schema.md` §7.

---

## 8. 3차 피드백 요약 (12/13, 29건 — 전부 코드 반영)

시뮬레이터 확인과 Figma 댓글 대조에서 나온 것. 자세한 원인 분석은 git 기록(`feat/feedback-3` 커밋)에 있음.

- **버그**: 저장 목록 `[object Object]`(contexts 임베드 400 → senses 아래로), 홈 탭 배지 '0', 검토 카드 눌림 때 '삭제' 비침(투명도 → 바탕색), 홈 언어 전환 때 블럭 흔들림(로딩 막대로 자리 고정), 'N번 저장함'이 뜻 수만큼 셈(캡처 단위로), 홈 끝 스크롤
- **설정을 DB로 (v2)**: `user_languages`(언어별 레벨·순서·자동 레벨), `profiles.quiz_size`·`hide_easy`, 알림 설정 모양 변경. 옛 기기 값은 첫 실행 때 1회 업로드
- **알림**: '알림 시간'(자동 + 직접 5개) / '알림 받지 않을 시간'(기본 없음) 분리. 위치 권한 없이 기기 시간대를 따름
- **화면**: 국기 + 언어 코드, 빈 화면 컴포넌트, 0-5 영상 칸, 출제량 SwiftUI 슬라이더(5~30), 언어 순서 SwiftUI 편집 목록, 다크 모드 팔레트(대비 테스트), 토스트는 루트 하나 + 하단(탭 막대·footer·키보드 위)
- **문구**: 0-2 서브텍스트, 7-2 제목, 6-5 결과("오늘 본 표현·만든 문장"), 5-2 개발 메모 문구 정리, 로그인 "익명 (기능 준비 중)"
- **새 기능**: 1-3 문장 고르기(공유 시트), 5-4 직접 입력 뜻 자동 생성(`define`), 적응형 레벨('잘 모르겠어요')
- **분석 속도**: 첫 AI 문제를 analyze에서 빼서 저장 뒤 백그라운드로, analyze effort high → medium. Vercel로 옮겨도 시간은 거의 안 줄어서(대부분 Haiku 생성) 안 옮김
- **12/13 추가 — 설정 학습 언어 시트**: 고른 언어(편집 모드 − ≡)와 안 고른 언어(+ 행)의 모양이 너무 달라서 온보딩 0-1과 같은 체크 목록으로 통일. 고른 언어 행 오른쪽 ≡를 잡고 위아래로만 끌어 순서 바꿈(`DragList.tsx`, SwiftUI `ReorderList` 제거). tsc·lint·test 통과, 시뮬레이터 확인 전
- **12/14 UI 검토 반영** (`fix/ui-review`): 12/13 코드 읽기로 찾은 22건을 추천대로. 고른 기본값은 `questions.md` '구현 중 추가 (12/14, UI 검토 반영)'

적응형 레벨 수치 (`app_settings.adaptive_level`, 관리자가 바꿀 수 있음)
| 항목 | 값 |
| --- | --- |
| 첫 조정 | 채점(규칙·LLM) 20개 이상 |
| 쿨다운 | 마지막 변경 뒤 7일 + 새 채점 20개 |
| 올림 | 최근 30개 정답률 ≥ 85% 그리고 현재 레벨 이상 카드 정답률 ≥ 75% (10개 이상) |
| 내림 | 최근 30개 정답률 < 50%, 또는 < 70%이면서 쉬운 단어를 펼쳐 저장한 비율 ≥ 30% |
| 폭·범위 | 한 번에 한 단계, A1~B2 |

평가는 퀴즈 세션 완료(`complete_quiz_session`) 때. 바뀌면 다음 앱 열기 때 토스트.

### 남은 확인 (답 없으면 지금대로)
- 검토할 표현이 남았는데 '학습 시작'을 누르면 안내할지 (은석·현우 의견 갈림) → 안내 없음
- 0-5 사용 가이드를 0-3 자동 저장보다 앞에 둘지 → 지금 순서

---

## 9. 분석 출력·언어별 처리 (12/13 5차 결정, 마이그레이션 v3)

- 출력 형식 `extract_v2`: 최상위 `contexts[]`(문장·번역·잘림 여부) + 후보는 `context_id`로 가리킴. 난이도·문법(`grammar`)·읽기(`reading`)·팁(`tip`)은 **뜻 단위**(papel 종이 A1 / 역할 B1)
- `kind`: word·phrase·idiom. 잘린 문장이면 저장 문맥 문제(b·d)를 안 만듦
- ja·zh: 뜻 매칭 n-gram을 글자 단위 1~4자로, 정규화 NFC → NFKC(전각·반각 같게). 채점은 가나만 쓴 답·병음 답도 정답(성조 무시), 읽기는 기본형 기준. 일본어 탁점이 지워지던 버그 고침
- 레벨은 ja·zh도 CEFR 하나 (JLPT·HSK 안 씀)
- FK는 한 칸으로 단순화, `contexts.expression_id` 삭제. 사용자 섞임 방지는 쓰기 규칙 + RPC 소유 확인 + 테스트가 맡음

---

## 10. 리스크

| 리스크 | 대응 |
| --- | --- |
| ~~클라우드 함수가 CORS 전 버전~~ | 12/14 재배포 + 원격 스모크 PASS |
| iOS 외부 배포 불가 | 팀원 iPhone 기록으로 H1 검증, 외부 사람은 웹·Android APK (§11) |
| 웹·Android에서 iOS 전용 부품(NativeTabs·`@expo/ui` SwiftUI·SF Symbol)이 깨짐 | 12/13 밤 처리: `*.ios.tsx` + 대체 `.tsx`, Material Symbols, CI app 잡에 웹 내보내기 (§11.1) |
| 브라우저에서 Edge Function 호출이 CORS로 막힘 | 함수 5개 공통 CORS 처리 + preflight 테스트 — 코드 끝, 배포 남음 (§11.1) |
| 발표장 같은 IP에서 익명 로그인 몰림 | 12/14 익명 로그인 IP당 150/h로 올림 (청중 40명 이내). 청중이 몰리면 LLM 하루 상한($1)이 먼저 걸릴 수 있음 → 발표 날 `/costs`에서 확인 |
| 시뮬레이터와 실기기 차이(확장 메모리) | 실기기 확인, 이미지는 업로드 전 축소(긴 변 1600px) |
| 뜻 매칭 오판 | "애매하면 새 뜻". 잘못 쪼갠 건 나중에 합칠 수 있음 |
| effort medium으로 추출 품질 하락 | 평가 세트로 비교, 떨어지면 high (상수 한 줄) |
| Edge Function 한계 | 지금은 LLM 대기 위주라 여유. 546·CPU 초과가 보이면 그 함수만 분리 |
| 무료 Supabase 프로젝트 일시정지 | 테스트 공백 뒤·발표 전 대시보드 확인 |
| 로컬에선 백그라운드 분석이 끝까지 안 돎 | `analyzing`에 멈추면 클라우드에서 확인 |
| 학교 Console이라 비용·한도를 못 봄 | `llm_calls` 기록 + 하루 상한. 웹 공개로 외부 사용자가 늘면 상한을 먼저 확인 |
| 관리자 웹 secret 키 노출 | 서버 전용, `NEXT_PUBLIC_` 금지, CI가 번들 검사 |
| 미리보기 배포·봇마다 빈 익명 계정 | 12/14 익명 계정을 0-1 '다음'에서 만들게 바꿈(`feat/deferred-anon-login`) |
| ~~익명 계정이라 앱 삭제 시 데이터 손실~~ | 12/14 개발용 고정 계정으로 팀원 기기는 해결. 배포본(웹·APK)은 여전히 익명 → 웹은 브라우저 데이터를 지우면 계정이 사라짐(웹 0-1에 안내) |

---

## 11. 사용자 배포 — 웹 · Android · iOS (12/13 저녁 결정, 12/13 밤 코드 준비)

MVP 과제의 "배포까지 완료" 기준. 백엔드는 이미 클라우드에 있으니(§0), **팀 밖 사람이 앱 화면을 직접 쓸 수 있게** 하는 작업. 새 기능은 없고, 같은 Expo 코드를 웹·Android에서 돌게 함.

| 경로 | 쓸 수 있는 사람 | 되는 기능 | 제약 |
| --- | --- | --- | --- |
| 백엔드 (Supabase) | — | 함수 5개 (CORS 버전 재배포 후) | §0 |
| **웹** (Expo web → Vercel) — 1순위 | URL만 있으면 누구나 | 온보딩·앱 안 추가(텍스트·사진)·검토·재저장·퀴즈·저장 목록·설정 | 공유 시트·로컬 알림 없음 |
| **Android APK** (EAS Build) — 2순위 | 링크로 받은 Android 사용자 | 웹과 같음 + 로컬 알림 | 공유 시트 없음 (Android 공유는 안 만듦) |
| iOS 실기기 — 지금대로 | 팀원 iPhone | 공유 확장 포함 전체 | 7일마다 재설치. TestFlight는 유료 계정이라 안 함 |

발표 때 보여줄 것: **웹 URL**(청중이 직접 써봄) + **팀원 iPhone 공유 데모** + (여유 있으면) APK 링크.

### 11.1 웹 (Expo web → Vercel)

> **12/15 배포 중단.** 임시로 만든 것이라 `HYE0NU/PQRST_web_legacy`(보관, 태그 `web-legacy-2026-12-15`)에만 남김. 이 레포에서는 `vercel.json`과 CI 웹 번들을 뺐고, `*.web.tsx`·`platform` 이벤트 같은 코드는 남아 있음(Android와 겹치는 부품이 있어 마감 전엔 안 지움). 아래는 당시 기록.

`react-native-web`·`react-dom`은 이미 의존성에 있음. 웹에서 안 되는 부품만 `Platform.OS` 분기 또는 `*.web.tsx`로 바꿔 끼움 — **iOS 쪽 코드는 손대지 않음**.

| 안 되는 것 | 웹 대체 (12/13 밤 실제로 한 것) |
| --- | --- |
| `NativeTabs` + SF Symbol 탭 아이콘 | NativeTabs가 웹(글자 탭)·Android(`md` 아이콘)도 그려서 유지. 웹 모양만 `public/index.html` CSS로 아래 고정 막대 |
| `@expo/ui` SwiftUI — 출제량 슬라이더, 알림 시간 휠 | `NativeControls.ios.tsx`(그대로) + `NativeControls.tsx`(웹·Android: −/+ 버튼, 시간은 시·5분 −/+). 언어 순서는 이미 `DragList`(gesture-handler)라 그대로 |
| `expo-symbols` (빈 화면 아이콘 등), `expo-glass-effect` | expo-symbols가 웹·Android에서 Material Symbols 글꼴로 그림 → `ui.tsx`에 SF → Material 이름 표. glass-effect는 쓰는 곳 없음 |
| 로컬 알림 (F8) | `notifications.web.ts`·`app-opened.web.tsx`. 0-4는 "복습 알림은 앱에서만 돼요" + '다음'(건너뛰기와 같음), 설정 알림 묶음 숨김 |
| 공유 확장·capture token·App Group | `share-store`가 iOS 밖에선 꺼짐(웹에서 token을 만들던 것 막음). 0-5는 웹·Android에서 '앱에서 바로 저장하기'만 |
| 사진 추가 | 12/14 결정: 웹은 사진 추가를 목표에서 뺌. 업로드가 `[object Object]`로 가던 버그는 PR #9에서 고쳤지만(가짜 Supabase로만 확인) 실제 확인은 안 함 |

- **Edge Function CORS** ✅: `_shared/cors.ts` `withCors` — `OPTIONS` 204, `Access-Control-Allow-Origin: *`, `-Headers`(`apikey`, `authorization`, `content-type`, `x-client-info`, `x-region`, `x-capture-token`), `-Methods`. 5개 함수 적용 + deno 테스트 3개. 앱·공유 확장엔 영향 없음
- **세션** ✅: supabase-js가 브라우저 저장소에 익명 세션을 둠 → 브라우저 데이터를 지우면 계정이 사라짐. 웹 0-1에 회색 한 줄 안내
- **지표 구분** ✅: `logEvent`·`logEvents`가 props에 `platform: ios | web | android` (DB 변경 없음). 관리자 웹 오늘 요약에 '플랫폼별(7일)' 표 — app_opened를 secret 키로 읽어 셈
- **배포 설정** ✅ 코드 / ⏳ Vercel 연결
  - `app.config.ts` `web: { output: 'single', bundler: 'metro', name: 'jupjup', lang: 'ko', favicon, … }`
  - Vercel **새 프로젝트**(관리자 웹과 별도), 같은 GitHub 레포, Root Directory `apps/mobile`. 빌드·출력·rewrite는 `apps/mobile/vercel.json`에 있음(`APP_VARIANT=web npx expo export --platform web` → `dist`, 모든 경로 → `/index.html`, `/_expo/static` 1년 캐시)
  - env: `apps/mobile/.env`의 `EXPO_PUBLIC_*` 공개값 2개만 Vercel에. 비밀값 금지
- **PWA** ✅: `public/manifest.json`·아이콘(192·512·apple-touch·favicon), `public/index.html` 템플릿 → 휴대폰 "홈 화면에 추가"로 아이콘·전체 화면. (Should) Android Chrome 공유 대상(Web Share Target)은 시간 남으면. iOS Safari는 미지원
- **CI** ✅: app 잡에 `APP_VARIANT=web npx expo export --platform web` + manifest 확인
- **끝났다는 기준**: Vercel URL에서 온보딩 → 앱 안 추가 → 검토 저장 → 퀴즈 → 결과가 데스크톱 Chrome·iPhone Safari·Android Chrome에서 동작, 콘솔 CORS 에러 없음, 관리자 웹에서 그 사용자·`platform=web` 이벤트가 보임

### 11.2 Android APK (EAS Build)

- ✅ `eas.json`에 `preview` 프로필 (`distribution: internal`, `android.buildType: "apk"`, `APP_VARIANT=preview`) → `eas build -p android --profile preview` → 설치 링크 공유. EAS 무료 플랜(대기열 있음), Expo 계정 로그인 필요
- ✅ `@expo/ui` SwiftUI 부품은 `.ios.tsx`로 갈라서 Android는 웹과 같은 대체 컨트롤
- 로컬 알림은 Android에서 동작 → 알림 권한(Android 13+ `POST_NOTIFICATIONS`) 확인
- 공유 시트는 iOS만 구현 → Android는 앱 안 추가만. 0-5 가이드도 웹과 같이 ✅
- **끝났다는 기준**: Android 에뮬레이터 또는 Android 폰에 설치해서 한 바퀴 + 알림 예약 확인

### 11.3 iOS

- 지금대로 팀원 iPhone Personal Team, 발표 직전 재설치. `eas.json` `production` 프로필은 남겨둠 (유료 계정이 생기면 TestFlight로)

### 순서

| 순서 | 작업 | 끝났다는 기준 | 상태 |
| --- | --- | --- | --- |
| 1 | Edge Function CORS | deno 테스트 + 로컬 브라우저에서 `/capture` 호출 성공 | ✅ 12/14 배포·원격 스모크·운영 웹에서 `/capture`·`/grade` 호출 성공 |
| 2 | 웹 대체 부품 (11.1 표) + `platform` 이벤트 props | `npx expo start --web`에서 한 바퀴, iOS 번들·`tsc`·lint 그대로 통과 | ✅ (가짜 Supabase로 온보딩·홈·목록·설정 확인) |
| 3 | Vercel 배포 + rewrite + CI 웹 내보내기 | 공개 URL에서 11.1 기준 통과 | ✅ 12/14 운영 배포·데스크톱 Chrome 한 바퀴 · ⏳ 휴대폰 브라우저 |
| 4 | PWA manifest·아이콘 | 휴대폰 홈 화면 추가 확인 | ✅ 파일 · ⏳ 휴대폰 확인 |
| 5 | Android APK | 11.2 기준 통과 | ✅ 프로필 · ⏳ 빌드·설치 |
| 6 | (Should) PWA 공유 대상 | Android Chrome에서 공유 → 검토 목록 | 안 함 |

**12/13 밤 확인한 것**: functions deno fmt·lint·check·test 67개 / 앱 `tsc`·lint·`npm test` 19개 / iOS JS 번들(SwiftUI 포함) / 웹 내보내기 → Supabase를 가짜 응답으로 막고 Chrome으로 온보딩 0-1~0-5·홈·저장 목록·설정(출제량 +) — 콘솔 에러 0, 경고 1(expo-notifications 웹 푸시 토큰, 무해) / 관리자 웹 `tsc`·lint·`next build`·secret 번들 검사.
**확인 못 한 것**: 실제 Supabase에 붙은 웹(작업 환경에서 supabase.co가 막힘), 사진 추가(웹 파일 선택·축소), 모바일 브라우저, Android.

---

## 부록. 지나간 결정 (요약)

코드 주석의 옛 절 번호: 옛 §12(3차 피드백) → 지금 §8, 옛 §13(관리자 웹) → §7, 옛 §14(분석 출력) → §9. 옛 상세(원인 분석·SQL 초안)는 12/13 저녁 정리 전 커밋의 `docs/plan.md`에 있음.

- 12/12 2차 피드백: 2-4 '문질러 선택' 삭제, 7-4 삭제 → 7-2 하나, 채점 2단계, 상태 라벨 삭제, 9-4 뜻 추가, 온보딩 건너뛰기 허용. 확정 문구 — 0-2 "앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요.", 8-1 "○○, 기억나시나요? 지금 복습하러 가기", 8-2 "연속 N일째! 오늘 안에 복습을 마무리해주세요"
- 12/13 오전: 스키마 D1~D10 확정, 백엔드 위치 결정, 관리자 웹을 MVP 기간에 만들기로, 캡차 대신 하루 LLM 예산 상한, 정식 로그인 없음(익명만)
- 12/13 오후: 와이어프레임 v3 기준으로 화면 다시 짬(탭 3개: 홈·저장 목록·설정, 검토는 홈 버튼으로), API 키 401 문제 해결(새 키)
- 12/13 저녁: 사용자 배포 방식 결정 — 사용자 웹은 Next.js로 따로 만들지 않고 같은 Expo 코드를 웹으로 내보내 Vercel에, Android APK 추가, iOS는 Personal Team 그대로 (§11)
- 12/13 밤: §11 코드 준비(`feat/web-deploy`) — 탭·아이콘은 기존 부품의 웹·Android 지원을 살리고, SwiftUI 컨트롤만 `.ios.tsx`로 갈라 대체
- 12/15: 본체 레포를 org `Pulse-PQRST/PQRST`로 이전, 관리자 웹을 개인 레포 `HYE0NU/PQRST_admin`으로 분리, 사용자 웹 배포 중단(`HYE0NU/PQRST_web_legacy`)
- 계획과 달라진 구현: FSRS는 앱이 아니라 서버, `feedback` 함수 없이 `grade`가 작문 피드백 같이, RPC 이름 `apply_confirm`·`apply_review`, 공유 확장은 `expo-targets` 2.6(SDK 58 그대로), capture token은 App Group UserDefaults
