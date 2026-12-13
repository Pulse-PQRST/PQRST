# MVP 개발·배포 계획 (가칭 PQRST / jupjup)

- 작성: 2026-12-12 (토), 2차 피드백 반영본 · 12/13 백엔드 위치 결정(§3.3)·3차 피드백(§12)·4차 결정(§13 관리자 웹·운영 지표·비용)·5차 결정(§14 분석 출력·언어별 특성·FK 단순화) 추가 · 마감: **2026-12-19 (토)**
- 기준: Notion「MVP 개발」(가설 H1~H4, 기술 스택, User Flow F0~F9), Figma `User Flow (Wireframe) 2` 댓글 전체, 2차 피드백 추천안 문서(석·현 답변 포함)
- 이 파일이 계획의 정본이에요. Notion에는 위치만 적어 주세요(팀 규칙).

### 판단 원칙 (2차 피드백 문서에서 가져옴)
1. 애매하면 뺀다 — 공유 → 저장 → 복습이 돌아가면 나머지는 제외
2. 디자인은 최소로 — 기본 컴포넌트와 OS 기본 동작
3. "예쁜가"보다 "동작하는가, 헷갈리지 않는가"
4. 화면·문구는 가볍게, **DB 구조와 데이터 수집만 신중하게**

---

## 0. 진행 현황 (12/13 기준)

| 항목 | 상태 | 브랜치 · 위치 |
| --- | --- | --- |
| DB 마이그레이션 v1 | ✅ 구현. 로컬 Postgres에서 스키마·RLS·cascade 검사 28개 통과 | `feat/db-migration-v1` · `supabase/migrations/20261213011500_schema_v1.sql`, `supabase/tests/db/schema_v1.sql` |
| `/capture` | ✅ 구현. 단위 테스트 12개 통과, 스모크 스크립트 `supabase/scripts/smoke-capture.sh` | `feat/capture-function` · `supabase/functions/capture/` |
| Expo 앱 뼈대 | ✅ SDK 58 + Expo Router, 익명 로그인, 탭 4개 자리. 타입·린트·iOS 번들 통과 | `feat/app-skeleton-ci` · `apps/mobile/` |
| CI | ✅ 작성: functions · supabase(진짜 로컬 Supabase로 DB 테스트 + `/capture` 스모크) · app · deploy | `feat/app-skeleton-ci` · `.github/workflows/ci.yml` |
| `analyze` + 다시 시도 | ✅ 구현. Haiku 5.5(effort high) 1회 + 뜻 매칭 보조(low), 첫 AI 문제 생성, 중복 자동 재저장·자동 저장. 단위 테스트 10개 | `feat/analyze` · `supabase/functions/_shared/analyze.ts`, `_shared/prompts/`, `functions/analyze/` |
| `/confirm` + RPC v1 | ✅ 구현. 검토 확정·새 뜻·재저장(Again)을 RPC 한 번에. RPC DB 검사 28개, TS 단위 테스트 11개 | `feat/analyze` · `functions/confirm/`, `_shared/confirm.ts`, `migrations/20261213120000_rpc_v1.sql`, `tests/db/rpc_v1.sql` |
| F1·F2 iOS 공유 확장 | ✅ 코드. `expo-targets` 2.6(SDK 58), 300자 줄이기·자동 닫힘·이미지 축소 업로드·이벤트 큐·capture token. Linux에서 iOS prebuild(확장 타깃·App Group·번들 ID)와 확장 JS 번들 확인. **시뮬레이터 확인 필요** | `feat/F1-share` · `apps/mobile/targets/share/`, `src/lib/capture-client.ts`, `src/lib/share-*.ts` |
| `/grade` (F6 채점) | ✅ 구현. 규칙(악센트·띄어쓰기 무시) → Haiku low, 작문 피드백 같이, ts-fsrs, 다음 AI 문제 백그라운드 생성. 단위 테스트 7개 | `feat/app-flows` · `functions/grade/`, `_shared/grade.ts`, `_shared/prompts/grade_v1.ts`·`next_item_v1.ts` |
| 앱 화면 F0·F5·F6·F7·F8·F9 + 앱 안 추가 | ✅ 코드. 온보딩 5단계, 검토 탭(배지·다시 시도·뜻 고르기·직접 입력·7-2), 퀴즈(플래시카드·빈칸·작문·결과), 로컬 알림, 저장 목록·표현 상세·뜻 추가, 설정, 홈(streak·붙여넣기·사진). 타입·린트·iOS 번들 통과. **시뮬레이터 확인 필요** | `feat/app-flows` · `apps/mobile/src/app/`, `src/lib/` |
| F3 JSON 가져오기 · F4 즉석 질문 | ⏸ 빼는 순서대로 안 함 (Should) | — |
| 백엔드 위치 결정 | ✅ 12/13 결정: 함수는 Supabase 유지, 웹·관리자는 이후 Vercel(화면만) — §3.3 | — |
| 와이어프레임 v3 화면 | ✅ 코드 커밋 (12/13 오후, 로컬) | `feat/ui-wireframe-v3` |
| 3차 피드백 29건 (시뮬레이터 확인 + Figma 댓글 대조) | ✅ 코드 — §12 순서 0~8 전부 (12/13 17시 세션: 2.8·4~8). 타입·린트·`npm test` 19개·iOS JS 번들 통과. **시뮬레이터 확인 필요**, 마이그레이션 v2·v3·admin view는 **클라우드 적용됨(12/13 17시)**, 함수 재배포는 남음(§11) | `feat/feedback-3` (`feat/ui-wireframe-v3` 위, 로컬 커밋·푸시 전) |
| 관리자 웹·운영 지표·LLM 비용 | ✅ 코드 — §13.6 순서 1~5 (12/13 17시): `llm_calls` 기록·하루 상한, 이벤트 3개+α, 검토 뜻 수정, admin view 19개, `apps/web`(Next.js 16) 타입·린트·build 통과. **Vercel 연결·관리자 계정·클라우드 적용은 사람 작업** (§11). 순서 6(Should)은 안 함 | `feat/feedback-3` (같은 브랜치에 이어서 — 마이그레이션이 v2·v3에 걸쳐 있어서) |
| 분석 출력 형식 v2 · 일본어·중국어 · FK 단순화 | ✅ 코드 — §14.7 순서 1~4 (12/13 17시): 마이그레이션 v3·`text.ts`·`extract_v2`(medium)·저장 뒤 첫 AI 문제·앱 표시. DB 테스트 162개·deno 64개. 순서 5(클라우드: 학습 데이터 비우기 → v2·v3·admin view 적용 → 함수 재배포)·6(ja·zh 평가)은 남음 | `feat/feedback-3` |

PR은 쌓인 순서대로: `feat/db-migration-v1` → `main`, `feat/capture-function` → `feat/db-migration-v1`, `feat/app-skeleton-ci` → `feat/capture-function`, `feat/analyze` → `feat/app-skeleton-ci`, `feat/F1-share` → `feat/analyze`, `feat/app-flows` → `feat/F1-share`. CI 파일은 `feat/app-skeleton-ci`부터 있어서 그 PR에서 처음 돈다.

**아직 확인 안 된 것 (12/13 "끝났다는 기준")**
- [ ] CI 첫 실행 통과 — 실제 Supabase(CLI 3.6.0) 위에서는 아직 한 번도 안 돌려봄
- [ ] 시뮬레이터에서 앱 실행 — `apps/mobile/README.md` 순서. 온보딩 첫 화면이 뜨면 익명 로그인 → profiles 트리거 → RLS 조회까지 동작 (설정 탭 "계정"에 익명 ID)
- [ ] 시뮬레이터 Safari·사진 앱에서 공유 확장 — `apps/mobile/README.md` "공유 확장" 절 (Linux에선 빌드만 확인됨)
- [ ] 시뮬레이터 한 바퀴 — 온보딩 → 공유 → 검토 저장 → 퀴즈 → 결과 → 알림 예약 (`apps/mobile/README.md` "한 바퀴 확인")
- [ ] 실기기 서명에서 App Group 동작 (무료 Personal Team, `group.com.pqrst.app.<APP_VARIANT>`) — §1 순서 8 실기기 확인 때. 안 되면 capture token 공유 방식(F1) 변경
- [ ] CI `supabase` 잡 스모크 첫 통과 (같은 스크립트가 클라우드에선 12/13 PASS)
- [x] 클라우드 Supabase 프로젝트 — `ckddkgjnajlcccfidyok` (PQRST, 서울, Postgres 17, gmail 계정). 12/13 Supabase 커넥터로 마이그레이션 2개 적용(원격 기록 버전을 레포 파일명과 맞춤 → `db push`가 다시 안 돌림), 스키마 지문(컬럼·제약·인덱스·정책·함수 본문)이 로컬과 같음 확인. 익명 로그인 켬. 앱 `apps/mobile/.env`는 이 프로젝트를 가리킴(Docker 없는 Mac용)
- [x] Edge Function 4개 배포 (12/13, Mac CLI `--use-api`) — capture·analyze·confirm·grade 모두 ACTIVE, verify_jwt=false
- [x] 클라우드 스모크 `smoke-capture.sh` PASS (12/13) — 익명 가입 → 공유·앱 안 텍스트 → 다시 시도 → 직접 입력 저장 → 재저장 → today_quiz → /grade → 세션 완료(streak 1)
- [x] **12/13 15시 해결 — 새 키로 교체, 이후 캡처 전부 `done`, `SMOKE_EXPECT_LLM=1` 스모크 PASS(앱 저장 목록·상세 select 200 포함).** 아래는 원래 기록: **클라우드 `ANTHROPIC_API_KEY`가 거절됨 (12/13 06:53~)** — 비밀값은 들어갔지만 Anthropic이 `401 authentication_error: invalid x-api-key`로 거절 → 앱에서 넣은 표현이 전부 `failed`(`llm_http_401`). 로컬 `supabase/functions/.env` 값이 `sk-ant-usr…`로 시작하는데, Claude Console에서 만든 API 키는 보통 `sk-ant-api03-`으로 시작함 → **Console(API Keys)에서 새 키를 만들어** 로컬 `.env`와 클라우드 Secrets 둘 다 교체. (그 전 05:08 2건은 `llm_missing_api_key`) `supabase/functions/.env`는 로컬 `supabase functions serve` 전용이라 배포해도 안 올라감 → 클라우드 함수는 프로젝트 Secrets만 읽음. 넣는 법(둘 중 하나, 재배포 불필요):
  - `supabase secrets set --env-file supabase/functions/.env --project-ref ckddkgjnajlcccfidyok`
  - 대시보드 → Edge Functions → Secrets → `ANTHROPIC_API_KEY` 추가
  - 넣은 뒤: 검토 탭에서 실패 항목 "다시 시도", 또는 `SMOKE_EXPECT_LLM=1`로 스모크
- [ ] GitHub 저장소 변수 `SUPABASE_PROJECT_REF=ckddkgjnajlcccfidyok`·`SUPABASE_PUBLISHABLE_KEY`, 비밀 `SUPABASE_ACCESS_TOKEN`·`SUPABASE_DB_PASSWORD` (넣기 전까지 deploy 잡은 건너뜀)
- [ ] 실제 Haiku로 추출 품질 확인 — 키 넣고 `SMOKE_EXPECT_LLM=1 ./supabase/scripts/smoke-capture.sh`, 평가 문장 30개(H2)
  - 12/13 15시 1차(Claude, `supabase/scripts/eval-hard-words.sh`, 레벨 B1): 고난도 문장 14개(영어 10·스페인어 4) **전부 `done`, 3~12초**. 어려운 단어·숙어를 거의 다 뽑고 뜻 풀이도 맞음, 활용형은 기본형으로(sidestepping→sidestep, tildó de→tildar de, dio su brazo a torcer→dar su brazo a torcer). 놓친 것·틀린 것 4건은 `docs/questions.md` [analyze] 품질 → 팀원 평가 30개(H2)는 그대로 필요

**구현하면서 계획과 달라진 것**
- Supabase CLI 3.x는 설정 파일이 `supabase/config.jsonc` (toml 아님). 익명 로그인 켬, `capture`는 `verify_jwt=false`
- 사용자 JWT 확인: `@supabase/server`의 `'user'` 모드는 비대칭 서명 키(kid)만 받아서 로컬 CLI의 HS256 토큰을 거절 → publishable 키 검사만 SDK에 맡기고, 사용자 JWT는 supabase-js `getClaims`로 확인. 다른 Edge Function도 같은 방식으로
- `/capture`는 모든 호출에 `apikey: <publishable>` 필수. 앱 안은 + `Authorization: Bearer`, 공유 시트는 + `X-Capture-Token`. 시트가 `client_capture_id`(uuid)를 보내면 재전송해도 1건
- H1 `share_sent` 이벤트는 `/capture`가 서버에서 기록 (나머지 시트 이벤트는 앱이 열릴 때 전송)
- FSRS는 앱이 아니라 **서버(Edge Function)가 계산** — 재저장 Again이 서버에서 일어나서 한 곳에 모음. ts-fsrs는 **5.4 고정**(6.x는 cards 칸이 안 맞음)
- §3.2의 `feedback` 함수는 따로 만들지 않고 `grade`의 작문 채점 응답에 피드백을 같이 받는다 (호출 1회 절약)
- §5 RPC 이름: `confirm_candidates`→`apply_confirm`, `submit_review`→`apply_review` (service_role 전용, 앱은 `/confirm`·`/grade`)
- 기본값으로 정한 것 → `docs/questions.md` "구현 중 추가" (12/13 오후 세션에서 33건 추가: analyze 11 · F1·F2 7 · 앱 15)

---

## 1. 진행 순서 (구현은 현우 Mac에서 Claude Code로 순차 진행)

날짜는 정하지 않는다. **앞 단계가 끝나면 바로 다음 단계로** 넘어간다 (일정이 빠듯해서 최대한 빨리). 마감은 제출일 하나뿐.

| 순서 | 구현 (현우) | 팀원 | 끝났다는 기준 |
| --- | --- | --- | --- |
| 1 ✅ 코드 | 레포·Supabase·Expo 뼈대, **DB 마이그레이션 v1** `(high)`, `/capture` | §4 ⚠️·§8 미결 확정 | 시뮬레이터에서 앱 실행, CI 통과 |
| 2 ✅ 코드 | iOS 공유 확장(F1) `(high)` + `analyze` `(high)` | 추출 평가 문장 30개 준비 | Safari 공유 → 서버 분석 → 원래 앱 복귀 |
| 3 ✅ 코드 | F5 검토 탭, 뜻 매칭 `(high)`, F7 재저장 | 평가 문장으로 추출 품질 확인 | 공유 → 검토 → 저장 |
| 4 ✅ 코드 | F6 퀴즈, 채점·FSRS `(high)` | 퀴즈 문구·알림 문구 확정 | 저장 → 퀴즈 → 복습 주기 반영 |
| 5 ✅ 코드 | F8 알림, F9 목록·설정, F2 스크린샷, 앱 안 사진 추가, F0 | 시뮬레이터 QA (Mac 팀원) | Must 전부 동작 |
| 6 | §12 3차 피드백 (§12 순서표 0 → 8: 버그 → 문구 → 마이그레이션 v2 → 알림·설정 화면 → 슬라이더 → …) | 시뮬레이터 QA | §12 순서표의 기준 |
| 7 | §13 관리자 웹 (§13.6 순서표). 마이그레이션 v2(§12 순서 3)가 들어가면 6과 겹쳐 진행 | 지표 화면 확인 | §13.6 순서표의 기준 |
| 8 | **기능 동결**(6이 끝나면) → 버그 수정, **실제 iPhone 설치 확인** | QA·버그 리포트 | 실기기에서 한 바퀴 |
| 9 | 마무리, Notion 기록 | 발표 준비 | 제출 |

**메모:** 순서 1~5 코드는 12/13에 끝냄. 각 단계의 "끝났다는 기준"(시뮬레이터 흐름)은 아직 — §0 "아직 확인 안 된 것" 참고. 시뮬레이터 확인·추출 품질(H2)은 6과 같이 진행. 관리자 웹(7)은 앱 사용자 기능이 아니라서 기능 동결 대상 밖 — 8과 겹쳐도 됨.

**§14 (12/13 5차):** 마이그레이션 v3·`extract_v2`·일본어·중국어 채점은 순서 6 안에서 §12 순서 3의 **클라우드 적용 전에** — v2·v3를 한 번에 올림 (§14.7).

**Claude Code effort:** 기본 medium(Opus 5.5). `(high)` 표시 작업은 세션 시작 전에 high로 올린다 — 되돌리기 어렵거나 디버깅이 긴 작업(마이그레이션·RLS, 공유 확장, `analyze`·뜻 매칭 프롬프트, 채점·FSRS).

**늦어지면 빼는 순서:** F3 JSON 가져오기 → F4 즉석 질문 → 앱 안 사진 추가 → F2 스크린샷. F1 → F5 → F6 → F7 → F8은 끝까지 지켜요.

---

## 2. 범위 (2차 결정 반영)

| 우선 | 흐름 | MVP 버전 |
| --- | --- | --- |
| Must | F1 텍스트 공유 | 300자 초과 시 시트에서 직접 줄이기(1-3b) 유지 → "보냈어요" 자동 닫힘. ~~1-3(텍스트 선택 단계)은 삭제~~ → **12/13: 1-3 문장 고르기를 MVP에 넣어 봄** (§12-I) |
| Must | F2 스크린샷 공유 | **2-4 '문질러 선택' 삭제.** 스크린샷 → (선택) OS 크롭·마크업(2-2) → 공유 → 바로 전송. 서버가 마크업 영역, 없으면 가장 큰 텍스트 덩어리 기준으로 추출 |
| Must | 앱 안에서 추가 | **포함(석·현 합의).** 홈 검색창과 F4 질문 채팅창에 사진 추가 버튼. 같은 분석 API에 `source=in_app` |
| Must | F5 검토 탭 | 상태(분석 중·완료·실패·중복), 실패 버튼은 "다시 시도". 원문에서 쓰인 뜻만 기본 체크. 쉬운 단어는 접어두고 펼치기 |
| Must | F6 오늘의 퀴즈 | 채점 **정답/오답 2단계**('거의 정답' 없음, 악센트·띄어쓰기 차이는 정답 처리 + 올바른 표기 표시). 작문은 스피너 → 결과 아이콘, 버튼은 '다음'만. 결과 화면에 "오늘 본 표현 N개 · 만든 문장 N개" |
| Must | F7 재저장 | 7-4 분기 삭제 → 7-2 하나로. 문구 "이미 저장된 표현이에요.", 보조 문구 삭제, 지난 문맥 보기 유지, 버튼 **'확인'**. 새 뜻이면 "새 뜻이 추가됐어요" 한 줄. 출처 추가·Again은 서버가 자동 처리 |
| Must | F8 복습 알림 | 온보딩에서 '건너뛰기' 허용 → 기본값(최근 학습 시간 + 21시 재촉) 자동. **12/13 3차(§12-D): 알림 시간 여러 개(time picker), 밤 무음 기본 없음, '알림 받지 않을 시간'은 따로 켜는 설정** |
| Must | F9 저장 목록·설정 | 상태 라벨 삭제, "다시 찾아봄" → "N번 저장함", **9-4에서 뜻 수동 추가 가능**, 설정에서 레벨 변경, 설정값은 화살표 왼쪽 우측정렬. **12/13 3차(§12-C): 레벨은 언어별, 학습 언어 순서 바꾸기, 설정을 계정(DB)에 저장** |
| Must | F0 온보딩 | 이전은 좌상단 뒤로가기, 선택 전 '다음' 비활성. 0-2 서브텍스트에 "앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요." **12/13: '잘 모르겠어요'는 A1에서 시작해 퀴즈 결과로 레벨 자동 조정(적응형)** (§12-I) |
| Should | F4 앱 내 즉석 질문 | 자유 입력만(예문 뽑기·단어장 칩 없음). 답변에서 그 표현이 쓰인 문장을 예문으로 저장. 난이도 표기 유지 |
| Should | 분석 완료 서버 푸시 | 자동 저장 끔일 때 "(단어) 외 N개" 형식. **Android만** (iOS 무료 계정은 원격 푸시 불가) |
| Should | F3 LLM 연동 | JSON 붙여넣기/공유로 가져오기 (플러그인·MCP 제외) |
| Must (내부) | 관리자 웹 | **12/13 결정으로 지금 만듦** — Next.js on Vercel, 지표 대시보드·사용자·캡처 원문 열람·LLM 비용 (§13) |
| MVP 이후 | 웹 버전 (사용자용) | Next.js on Vercel, 화면만 (§3.3) |
| 제외 | 오늘의 추천 탭, 홈 위젯, Voice to text, 새 콘텐츠 추천, MCP 연동, 햄버거 메뉴 | |

**F 번호와 사용 순서:** F 번호는 Notion User Flow의 묶음 순서(F0 온보딩 · F1~F4 입력 방법 · F5 검토 · F6 퀴즈 · F7 재저장 · F8 알림 · F9 목록·설정)라 실제 사용 순서와 다르다. Figma 화면 번호(0-1~9-5)·브랜치·코드·`questions.md`가 모두 이 번호를 쓰므로 **번호는 바꾸지 않는다** (12/13 결정). 사용 순서: F0 → F1·F2·앱 안 추가(·F3·F4) → F5 → F7 → F6 → F8 → F9.

---

## 3. 아키텍처

```
[다른 앱] ─공유→ [공유 시트 (iOS Share Extension / Android 투명 Activity)]
                     │ POST /capture  (source=share, 기기별 capture token)
[앱 안 사진·텍스트] ─┘ POST /capture  (source=in_app, 로그인 세션)
                     ▼
           [Edge Function: capture] → 202 즉시 응답 → 시트 닫힘, 원래 앱 복귀
                     │ EdgeRuntime.waitUntil(analyze)
                     ▼
           [analyze] Claude Haiku 5.5 (medium, 1회 — 12/13 #28, 원래 high)
             입력: 원문/이미지 + 사용자 레벨 + 같은 표현의 기존 뜻 목록
             출력: 후보 표현, 뜻(기존 뜻 ID 또는 새 뜻), 난이도 — AI 문제는 저장 뒤 백그라운드(#28)
                     │
       중복 뜻 → F7(Again) · 자동 저장 켬 → 저장 · 끔 → 검토 탭 + 푸시
                     ▼
           [Postgres + RLS]  ← 앱(Expo Router, supabase-js, ts-fsrs)
                             ← 관리자 웹(Next.js on Vercel, §13) · (MVP 이후) 사용자 웹 — 같은 API·DB view
```

### 3.1 앱
- Expo 최신은 SDK 58. 공유 시트 라이브러리 호환을 스파이크에서 확인하고, 안 되면 SDK 57 고정.
- 공유 시트: 시트 안에 UI(300자 카운터)를 띄우고 보낸 뒤 원래 앱으로 돌아가야 해서 `expo-sharing`(앱을 여는 방식)은 안 맞아요. iOS는 `expo-share-extension` 또는 `expo-targets`, Android는 투명 Activity + `finish()`.
- **F2가 단순해져서 시트 안에 이미지 선택 UI가 필요 없어졌어요.** 이미지는 축소만 해서 그대로 업로드 → iOS 확장 메모리 리스크가 줄어요.
- 인증: Supabase 익명 로그인. 공유 시트는 기기별 `capture token`(DB엔 해시만)으로 `/capture` 호출 — 앱과 확장이 같은 refresh token을 갱신하다 충돌하는 문제를 피하려는 것.
- FSRS: `ts-fsrs`. 정답 → Good, 오답 → Again, 플래시카드는 사용자 자가 평가. 재저장은 서버에서 Again.
- 알림: `expo-notifications` 로컬 예약(앱 열기·퀴즈 완료 시 재예약, 퀴즈 완료 시 21시 재촉 취소).

### 3.2 Edge Functions (Supabase, 서울 리전)

| 함수 | 역할 |
| --- | --- |
| `capture` | 텍스트(≤300자)·이미지 받기 → `captures` 생성 → 202 → 백그라운드 `analyze` |
| `analyze` | Haiku 1회 호출. 같은 `norm_key`의 기존 뜻 목록을 같이 넘겨서 "같은 뜻이면 기존 ID, 애매하면 새 뜻". 실패 시 `failed` + `/analyze/retry` |
| `grade` | 규칙 채점(정규화·악센트·띄어쓰기 무시, 정답 후보 비교) 실패 시 Haiku(low) |
| `feedback` | 작문 AI 피드백 — 퀴즈 완료 화면에서 한 번에 |
| `ask` | F4 질문 → 답변 + 표현 후보 + 표현이 쓰인 문장 |
| `import-llm` | F3 JSON 검증 후 검토 탭으로 (Haiku 호출 없음) |

**문제 출제 시점** (은석 1차 댓글의 a~e 유형): 플래시카드·저장 문맥 빈칸·저장 문맥 작문(a, b, d)은 저장된 데이터로 바로 만들고, AI 예문 빈칸·작문(c, e)은 ~~저장할 때 `analyze`가 첫 문제를 같이 만들고~~ → **12/13 #28: 저장 직후 백그라운드에서 첫 문제를 만들고**(analyze 응답을 줄여 검토 목록에 빨리 뜨게), **그 문제를 풀고 나면 다음 문제를 백그라운드로 미리 생성**(1안). 자정 일괄 생성(2안)은 몰림, 퀴즈 시작 시 생성(3안)은 대기 시간 문제가 있어서요.

### 3.3 백엔드 위치 결정 (12/13, 개발자 피드백 검토)

피드백 "React Native를 공유 창구·껍질로 두고, 내부는 Vercel + Next.js 웹으로"를 **무료 플랜 기준, 이후 기능 추가까지 고려해서** 검토한 결과예요. 코드를 다시 짜는 비용은 판단에서 뺐어요(구현은 AI가 맡음).

| 부분 | 위치 | 이유 |
| --- | --- | --- |
| 사용자 요청 함수 (`capture`·`analyze`·`confirm`·`grade`, 이후 F3·F4·외부 LLM·MCP 연동·예약 작업) | **Supabase Edge Functions 유지** | "짧은 요청 + LLM 응답 대기 + DB 쓰기" 형태라 한계(CPU 2초·메모리 256MB·무료 150초)에 안 닿음. LLM 대기는 비동기 I/O라 CPU 시간에 안 들어감. DB·Auth·Storage와 한곳에서 관리. 무료 플랜에 상업 이용 제한 없음, 월 50만 호출 |
| 앱 화면 | **Expo(React Native) 유지** | 공유 확장·로컬 알림이 네이티브 기능. WebView 껍질로 가면 세션 공유·브리지 작업이 새로 생김 |
| 관리자 페이지 (§13) · 웹 버전 (MVP 이후) | **Next.js on Vercel, 화면만** | 같은 Edge Function API와 DB view를 읽음. 백엔드를 두 곳으로 나누지 않음. 외부 iPhone 설치 불가(§7) 문제도 웹으로 검토·퀴즈를 열어 보완 가능. Vercel Hobby는 비상업 개인 용도만 → 유료화하면 Pro |
| 무거운 미디어 처리 (릴스·유튜브 자막·음성 추출, ffmpeg 등 — 하게 되면) | 별도 작업 서버 또는 외부 API | Supabase·Vercel 무료 함수 모두 한계를 넘음 |

**나중에 옮기기 쉽게 지킬 것** (지금 코드가 이미 이 구조)
- 비즈니스 로직은 `_shared/`의 순수 함수로, Supabase에 묶인 코드는 각 함수의 `index.ts`·`deps.ts`에만
- 앱·웹은 Edge Function API와 RLS가 걸린 조회로만 백엔드를 씀
- 통계·집계는 DB view·RPC로 — 관리자 화면을 어디에 만들든 그대로 씀
- 함수 하나가 한계에 걸리면(로그에 546 `wall clock time limit reached`, CPU 초과) 그 함수만 옮김

---

## 4. DB 스키마

권장안은 **`docs/schema.md`** 에 있어요 (표현 → 뜻 → 문맥, 뜻마다 카드 1장, 답 원문은 review_logs 칸 하나로 저장 등). 12/13 확인 후 마이그레이션 v1로 확정.

---

## 5. 역할

| 사람 | 역할 |
| --- | --- |
| 정현우 (Mac) | **MVP 구현 대부분** — Claude Code로 앱·백엔드·배포. PR은 계속 올리고 셀프 머지 전에 팀원 한 명이 훑어보기 |
| Mac 팀원 | 시뮬레이터 QA(`main` 받아서 `run:ios`), 화면·문구 검토, 실기기 확인(§1 순서 8) |
| Windows 팀원 | Haiku 추출 평가 세트(H2): 실제로 저장하고 싶었던 문장 30개 + 기대 결과 → 결과 비교. Supabase 대시보드로 데이터 확인, 알림·퀴즈 문구 |

---

## 6. 레포·백엔드 배포

```
PQRST/
├─ apps/mobile/          # Expo Router 앱 + 공유 시트 타깃
├─ apps/web/             # Next.js 관리자 웹(§13) · 이후 사용자 웹 — Vercel
├─ supabase/{config.jsonc,migrations,functions,tests/db,scripts,seed.sql}
├─ docs/                 # 정본: plan.md, schema.md, questions.md
└─ .github/workflows/
```
- PR 기반, `main` 직접 수정 금지. 브랜치 `feat/F1-share-text` 형식.
- Supabase 클라우드 1개(prod) + 각자 로컬 `supabase start`.
- 비밀값은 `supabase secrets set ANTHROPIC_API_KEY ...` (레포에 넣지 않기).
- **env는 배포 대상별로 나눔** (루트에 모으지 않음): `supabase/functions/.env`(로컬 함수 비밀값, 클라우드는 `supabase secrets`) · `apps/mobile/.env`(`EXPO_PUBLIC_*` 공개값만) · 웹을 붙이면 `apps/web/.env` + Vercel 프로젝트 설정. 비밀값과 공개값을 한 파일에 섞지 않아요 — 비밀값이 앱·웹 번들에 들어가는 실수를 막으려고.
- GitHub Actions: PR → 타입체크·린트·`supabase db lint` / `main` → `supabase db push` + `supabase functions deploy`.
- 배포 후 스모크 테스트: `/capture`에 샘플 → `status=done` 확인.

---

## 7. 개발·배포 환경 — iPhone 우선 (유료 Apple 계정 없음)

**목표: iPhone 버전 먼저.** 코드는 Expo 하나라 Android는 같은 코드로 나중에 빌드만 추가하면 돼요.

### 개발: Mac의 iOS 시뮬레이터 (Mac 2명)
- `npx expo run:ios` → 시뮬레이터에 바로 설치. 서명·개발자 모드 필요 없음.
- 화면비 확인: 시뮬레이터 기기를 바꿔가며 (iPhone SE 같은 작은 화면 / 일반 / Pro Max) 확인.
- 시뮬레이터에서 되는 것
  - 공유 확장: 시뮬레이터의 Safari·사진 앱에서 공유 → 우리 확장 실행
  - 스크린샷 공유(F2): Mac 이미지 파일을 시뮬레이터에 끌어다 놓으면 사진 앱에 들어감 → 마크업·공유
  - 로컬 알림(F8)
  - 푸시 화면 확인: `xcrun simctl push`로 가짜 푸시 표시 가능 (실제 서버 발송은 아님)
- 시뮬레이터로 확인이 안 되는 것
  - 공유 확장 **메모리 한도**와 실제 속도 (시뮬레이터는 Mac 자원을 씀)
  - 다른 실제 앱(인스타·유튜브 등)에서 공유하는 흐름
  - → **실기기 확인 단계(§1 순서 8)에서 한 번은 실제 iPhone에 설치해서 확인** (그때만 iPhone 개발자 모드 1회 켜기 + Xcode 무료 Personal Team 서명)

### 실기기 설치 (데모·최종 확인용)
- Personal Team은 사람마다 분리돼 있어서 두 Mac이 같은 번들 ID·App Group을 쓸 수 없어요 → `app.config.ts`에서 `APP_VARIANT`로 개발자별 접미사 (예: `com.pqrst.app.hyeonu`).
- 설치 후 7일 지나면 다시 설치. 발표 직전에 재설치.
- 원격 푸시 불가 → "분석 완료 푸시"는 iOS에서 빠짐. 검토 탭 배지로 대체.
- 외부 사람 iPhone에는 설치 불가 → **H1~H4 검증은 팀원 iPhone 2대 사용 기록이 중심**이 돼요. 외부 테스트가 필요해지면 그때 Android APK 빌드(무료), 웹 버전(§3.3, 공유 제외 기능만) 또는 유료 계정을 검토.

### Windows 팀원 역할 (iOS 시뮬레이터를 못 쓰므로)
플랫폼과 상관없는 부분을 맡는 걸 추천: Supabase 스키마·Edge Functions·Haiku 프롬프트(추출 품질 = H2) 또는 채점 규칙·FSRS 로직처럼 화면 없는 코드. 화면 작업을 한다면 Android 에뮬레이터로 같은 화면을 확인.

### 나중에 바꾸기 쉽게
`eas.json`에 `production` 프로필을 미리 만들어 두면, 유료 계정이 생겼을 때 접미사만 빼고 TestFlight로 옮길 수 있어요.

---

## 8. 2차 피드백 정리 (Figma 댓글 ↔ 추천안 문서)

### 확정 (추천안 문서 + 댓글 합의)
| 화면 | 결정 |
| --- | --- |
| 0-1·0-2·4-2·5-2 | 체크박스 원형·우측 끝 배치로 통일, 선택 시 명확한 대비 |
| 0-2 | 서브텍스트 "앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요." · 좌상단 뒤로가기 · 다음 버튼 비활성→활성 |
| 0-3·0-5 | 하단 안내 문구를 위로 올림 / 0-5 하단 안내문구 삭제, 아이콘 크게 |
| 0-4 | 미선택 시 회색 '건너뛰기' → 기본값 자동 적용. ~~시간 추가 팝업·'받지 않을 시간' 없음~~ → 3차에서 바뀜 (§12-D) |
| 홈 | 설정은 하단 탭 유지 · streak 숫자만 크게·굵게 · 국기 크게 · 검색창에 사진 추가 버튼 |
| 홈 | '검토할 표현'(왼쪽) · '학습 시작'(오른쪽), notch 대신 버튼 활성 상태로 검토할 게 있음 표시 |
| 1-5 | 푸시 문구 "(단어) 외 N개" 유지 |
| 2-2 / 2-4 | 2-2(OS 크롭·마크업) 유지, **2-4 삭제** |
| 4-2 | 난이도 표기 유지(단어 옆 회색 작은 글씨) · 저장 시 로딩 → 체크 |
| 5-1 | 버튼 "다시 시도", 본문 서브텍스트 삭제 · 저장 시간은 현행(dot) |
| 5-2 | 표준 화살표 아이콘을 크고 굵게 + 행 전체 터치 · 쉬운 단어 접어두기 |
| 5-3 | 원문에서 쓰인 뜻만 기본 체크, 문맥 뜻은 검정으로 강조 |
| 6-4 | 스피너 → 결과 아이콘, 버튼은 '다음'만 |
| 6-5 | "오늘 본 표현 N개 · 만든 문장 N개" |
| 7-2·7-4 | 위 §2 F7 참고 (버튼 '확인') |
| 9-1 | 선택 표시는 검은 배경 + 흰 글자 배지 |
| 9-2 | 정렬 드롭다운을 위로, 개수와 정렬 기준 분리 |
| 9-3 | 상태 라벨 삭제, "N번 저장함" |
| 9-4 | 뜻 추가 가능, '취소'는 '저장'과 같은 크기(색·굵기만 다르게), 성 표기는 해당 언어 명사만 |
| 9-5 | 설정값 우측정렬 · 프로필 블록 분리('로그인 및 프로필') · 메뉴 그룹 간격 넓힘 · 슬라이더 핸들 크게 |

### 2차 때 안 정해졌던 것 → 12/13 모두 확정 (§13.5)
| 화면 | 쟁점 | 결정 |
| --- | --- | --- |
| 0-2 | 현우 댓글 "서브 텍스트 바꿔야 할듯" | ✅ 12/13 위 확정 문구 유지 |
| 0-3·0-4 | 설명 한 줄(현우) vs 두 줄(용성) | ✅ 12/13 한 줄 + 회색 서브텍스트 |
| 8-1·8-2 | 알림 문구 (말투 미정) | ✅ 12/13 8-1 용성안 "○○, 기억나시나요? 지금 복습하러 가기", 8-2 현우안 "연속 N일째! 오늘 안에 복습을 마무리해주세요" |
| 6 | 답 원문 저장 | ✅ 12/13 확정: MVP 기간 한정 저장 (schema.md D9) |

---

## 9. 가설 지표 (`events`)

| 가설 | 지표 | 이벤트 |
| --- | --- | --- |
| H1 | 공유 → 전송 완료율, 300자 초과 후 이탈률, 전송 후 앱을 열지 않은 비율 | `share_opened`, `share_over_limit`, `share_sent`, `share_cancelled`, `app_opened{from: notification·share·direct}` |
| H2 | 수정 없이 확정한 비율, 직접 입력·뜻 추가 비율, 저장 뒤 뜻 수정 비율 | `review_confirmed{edited, manual_added}`, `sense_edited` (12/13 추가) |
| H3 | 사용자당 JSON 가져오기 수 | `llm_import` |
| H4 | D1·D3·D7 퀴즈 완료율, 재저장 비율 추이 | `quiz_completed`, `resave_detected` |

**보는 방법 (12/13 결정):** 지표는 `admin` 스키마의 DB view로 만들고 **관리자 웹(§13)** 에서 본다. 그 전까지는 Supabase 대시보드. 위 가설 지표 외 운영 지표(성장·온보딩·분석 품질·학습·알림·콘텐츠·비용)와 새 이벤트(`onboarding_step`·`sense_edited`·`setting_changed`), LLM 사용량 테이블(`llm_calls`)은 §13.2·13.3.

---

## 10. 리스크

| 리스크 | 대응 |
| --- | --- |
| iOS 외부 배포 불가 | 팀원 iPhone 기록으로 검증, 필요 시 Android APK 또는 웹 버전(공유 제외) 추가 (§7, §3.3) |
| 시뮬레이터와 실기기 차이(확장 메모리) | 실기기 확인(§1 순서 8), 이미지는 업로드 전 축소 |
| 공유 시트 라이브러리 SDK 호환 | 스파이크에서 판단, SDK 57 고정 또는 앱 열기 방식으로 후퇴 |
| 뜻 매칭 오판 | "애매하면 새 뜻" 규칙. 잘못 쪼갠 건 나중에 합칠 수 있음 |
| 스크린샷에서 엉뚱한 영역 추출 | 마크업 우선 → 가장 큰 텍스트 덩어리. 실패 시 검토 탭에서 직접 입력 |
| 남은 기간에 범위 과다 | Must 먼저, §12 뒤 기능 동결 (§1) |
| Edge Function 한계 (CPU 2초·메모리 256MB·무료 150초) | 현재 함수는 LLM 대기 위주라 여유. 로그에 546·CPU 초과가 보이면 그 함수만 분리 (§3.3) |
| Supabase 무료 프로젝트가 오래 안 쓰면 일시정지될 수 있음 | 테스트 공백기 뒤·발표 전 대시보드에서 상태 확인 |
| 로컬에선 백그라운드 분석이 끝까지 안 돌 수 있음 (CLI가 응답 뒤 인스턴스 종료) | 로컬에서 `analyzing`에 멈춰도 클라우드에서 한 번 더 확인 |
| Anthropic Console이 학교 계정이라 사용량·월 한도를 바로 못 봄 | 호출마다 `llm_calls`에 토큰·비용 기록, 관리자 웹 `/costs`, 하루 예산 상한 (§13.3) |
| 관리자 웹의 secret 키 노출 | 서버 컴포넌트·Route Handler에서만 사용, `NEXT_PUBLIC_` 금지, `admin` view는 service_role만 (§13.1) |
| 익명 계정이라 앱을 지우면 데이터가 사라짐 (H4 D7 지표가 팀원 기기 2대에 달림) | 팀 규칙 "발표 끝날 때까지 앱 삭제 금지", 재설치는 Xcode 덮어 설치 (§13.5) |

## 11. 바로 할 일
- [ ] Mac 2명: Xcode + iOS 시뮬레이터 설치 확인
- [ ] Windows 1명: 담당 트랙 확정 (백엔드·프롬프트 추천)
- [x] §4 ⚠️ 항목과 "답 원문 저장" 확정
- [x] §8 미결 4건 정리 (12/13, §13.5)
- [x] GitHub 레포 (`HYE0NU/PQRST`)
- [x] Supabase 클라우드 프로젝트 생성 (`ckddkgjnajlcccfidyok`) · [ ] GitHub Actions 변수·비밀 (§0)
- [x] Anthropic API 키 — 로컬 `supabase/functions/.env` · [ ] 클라우드 Secrets (§0)
- [x] 백엔드 위치 결정 (§3.3)
- [x] 관리자 메뉴·통계 항목 결정 (12/13, §13)
- [ ] Vercel 프로젝트 만들고 GitHub 레포 연결(Root Directory `apps/web`), env 3개 (§13.4, `apps/web/README.md`)
- [ ] 관리자 계정(이메일) 만들고 `app_metadata.role = 'admin'` 지정 (SQL은 `apps/web/README.md`)
- [ ] 클라우드 대시보드 → Data API → Exposed schemas에 `admin` 추가 (관리자 웹이 view를 읽음)
- [x] §14.7 순서 5 클라우드 DB (12/13 17시, 현우 승인, Supabase 커넥터) — 학습 데이터 비움(captures 26·expressions 7·세션 3·채점 6, profiles streak 0 / profiles 4·capture_tokens 3·events 40 남김) → 마이그레이션 v2·v3·admin view·`revoke_trigger_fn` 적용, 원격 기록 버전을 레포 파일명과 맞춤 → **스키마 지문이 로컬과 같음**(함수·제약·인덱스·정책·권한·칸 권한·admin view 해시 일치)
- [ ] **함수 5개 재배포 — 지금 클라우드는 새 DB + 옛 함수라 분석·저장이 실패함.** Mac 터미널에서 `cd ~/Projects/PQRST && supabase functions deploy --project-ref ckddkgjnajlcccfidyok --use-api` (capture·analyze·confirm·grade + 새 `define`, `config.jsonc`가 모두 verify_jwt=false). 이 환경에선 supabase.com API가 막혀 커넥터로 소스 380KB를 손으로 옮겨야 해서 안 함 → 그다음 `SMOKE_EXPECT_LLM=1 ./supabase/scripts/smoke-capture.sh`(클라우드 URL·publishable 키)
- [ ] 앱 다시 빌드 (`npx expo run:ios`) — 이번 세션 화면이 `@expo/ui`(SwiftUI 슬라이더·시간 휠·순서 바꾸기 목록)를 처음 써서 네이티브 빌드가 새로 필요
- [ ] 팀 공지: 발표 끝날 때까지 앱 삭제 금지 (§13.5)
- [ ] §12 3차 피드백 "확인할 것" 11건 답 (없으면 추천안대로 진행)
- [ ] §14.8 "확인할 것" 3건 답 (없으면 기본값대로)

---

## 12. 3차 피드백 — 시뮬레이터 확인 후 수정 목록 (12/13)

현우가 시뮬레이터(iPhone 18 Pro Max)에서 `feat/ui-wireframe-v3` 화면을 보고 낸 15건 + Figma 댓글과 대조해서 찾은 4건(#16~19, 아래 H). **버그(A) 먼저**, DB가 바뀌는 것(C)은 마이그레이션 v2 한 번으로 묶는다(판단 원칙 4). 브랜치 `feat/feedback-3` (`feat/ui-wireframe-v3` 위).

| # | 요청 | 결정 · 추천안 | 묶음 |
| --- | --- | --- | --- |
| 1 | 0-2 "지금 수준은 어느 정도인가요?"를 언어별로 | 0-1에서 고른 언어마다 0-2를 한 화면씩 ("영어 수준은 어느 정도인가요?") | C |
| 2 | 기본 알림 = 최근 공부한 시간대, time picker로 여러 개, 밤 제한 없음, 나라별 시간대 | 자동(최근 공부 시간대) 1줄 + 직접 추가한 시간들. 밤 무음 기본 없음. **위치 권한은 필요 없음** — 로컬 알림이 기기 시계를 따름 | D |
| 3 | 0-5 "이렇게 저장해요" 블록 안에 GIF | 가능 (`expo-image`가 GIF·애니메이션 WebP 재생). 지금은 자리만, 파일 오면 교체 | B |
| 4 | 저장 목록 빈 화면에 `[object Object]` + 가운데가 심심함 | **버그 — 원인 확인됨**(아래 A). 빈 화면엔 옅은 회색 아이콘 + 안내 | A·B |
| 5 | 학습 언어 여러 개 골라도 "지금 공부 중"이 하나만, 순서 바꾸기 | 고른 언어 모두 "공부 중". 행 왼쪽 핸들(≡)로 위아래 이동 | B·C |
| 6 | 설정 레벨도 언어별로 | '레벨' 시트 위에 언어 칩, 아래 레벨 목록 | C |
| 7 | '알림 받지 않을 시간 · 시간 추가' → '알림 시간', time picker, 받지 않을 시간은 따로 | '알림 시간' 시트 + **'알림 받지 않을 시간' 행 따로**(기본 없음, 켜면 시작·끝 2개) | D |
| 8 | 로그인 subtext | "익명 (기능 준비 중)" | B |
| 9 | 출제량 5~30, 5 단위, 슬라이더가 안 매끄러움 | 6칸 슬라이더 + 숫자 표시. 지금은 **슬라이더가 아니라 점 3개를 누르는 버튼**이라 드래그 자체가 없음 → 진짜 슬라이더로 | E |
| 10 | 계정이 생기면 설정도 저장돼야 | 기기에만 있던 설정(학습 언어·출제량·쉬운 단어 가리기)을 DB로 | C |
| 11 | 홈 스크롤이 리스트 끝을 넘어감, 최근 저장 길이 제한? | iOS 기본 바운스만 남기고 끝 아래 빈 공간 없애기. 최근 저장 **5개 + '전체 보기 →'** | A |
| 12 | 홈 우상단 언어 칩이 글자만 | 국기 + 코드 (🇺🇸 EN · 🇪🇸 ES · 🇯🇵 JA · 🇨🇳 ZH) | B |
| 13 | 다크 모드 가독성 | 흐린 글자(hint)·안 보이는 테두리(line·divider) 색 올리기, 색 빠진 글자 고치기, 공유 시트 팔레트 맞추기 (아래 F) | F |
| 14 | 저장 완료 같은 토스트가 하단 탭 막대에 가려짐, 다른 알림도 비슷할 듯 | ~~토스트를 **화면 위쪽**(상태 표시줄 아래)으로~~ 옮기고 앱 전체에서 한 곳에서 띄움 (아래 G) → **12/13 #24: 위치는 다시 아래로** | G |
| 15 | 표현을 입력하면 '실패'로 뜸 | **코드 버그 아님 — 클라우드 API 키가 거절됨(401)**. 새 키로 바꾸고 '다시 시도'. 실패 카드에 이유 한 줄 표시 (아래 G) | G |
| 16 | (Figma #108·#113) 0-2 서브텍스트 | 앱이 와이어프레임 v3 문구("추출할 표현의 난이도에 반영돼요…")로 되어 있음 → 확정 문구 **"앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요."** | H |
| 17 | (Figma #92) 7-2 제목 | 앱 "이미 저장된 내용이에요." → 확정 **"이미 저장된 표현이에요."**, 보조 문구 없음, 버튼 '확인' | H |
| 18 | (Figma #91·#31·#56) 6-5 결과 | 앱 "N문제 · 정답 x · 오답 y" → 확정 **"오늘 본 표현 N개 · 만든 문장 N개"** + '틀린 문제·피드백'과 '오늘 본 표현' 목록 | H |
| 19 | (Figma #15) 5-4 직접 입력 | 숨긴 표현 일치 검색 → 없으면 **Haiku(low)가 뜻을 만들어 후보에 추가**. 지금은 사용자가 뜻을 직접 적음 | H |
| 20 | (12/13 추가) 검토할 표현 목록에서 항목을 누르는 동안 카드가 반투명해지며 뒤의 '삭제' 버튼이 비쳐 보임 | **버그 — 원인 확인됨**(아래 A). 누름 표시를 투명도 대신 바탕색 변화로 | A |
| 21 | (12/13 추가) 홈에서 언어를 바꾸면 '오늘의 퀴즈' 블럭 글자가 바뀌면서 아래 블럭들이 위아래로 움직임. 로딩 중에도 글자 자리를 미리 잡아두면? | **버그 — 원인 확인됨**(아래 A). 로딩 중에도 같은 두 줄 자리를 그대로 두고 숫자만 '–'로 | A |
| 22 | (12/13 추가) 5-2 표현 고르기: 뜻마다 나오는 sub-text가 의도와 다름, '그대로 저장하면 추천 뜻만 저장돼요' 삭제, 후보 행 sub-text는 끝을 줄여 한 줄로 | 와이어프레임 개발 메모가 그대로 화면 문구로 들어감 → 뜻 행 sub-text 정리, 안내 줄 삭제, 후보 행은 펼쳐도 한 줄 (아래 B) | B |
| 23 | (12/13 추가) 한 단어에서 뜻을 2개 저장해도 'N번 저장함'이 2로 셈 | **버그 — 원인 확인됨**(아래 A). '저장 횟수' = 문맥 행 수인데 체크한 뜻마다 문맥 행이 생김 → 캡처 단위로 셈 + 문맥 아닌 뜻엔 문장을 안 붙임 | A |
| 24 | (12/13 추가) 토스트가 위에서 뜨는데 하단이 나음 — 탭 막대에만 안 가리게 | **#14 결정 변경**: 토스트를 다시 **아래쪽**으로, 탭 막대·하단 버튼·키보드 바로 위에 (아래 G) | G |
| 25 | (12/13 15시) 홈 로딩 중 '–문제'가 보였다가 문제 없는 언어면 '오늘은 쉬어요'로 바뀌어 어색함 (#21 고친 것의 후속) | 로딩은 결과를 단정하지 않는 **회색 막대 두 줄**(같은 줄 높이 34·19) → 숫자든 빈 상태든 자연스럽게 바뀜 | A |
| 26 | (12/13 15시) 저장 목록에서 언어를 바꿀 때 로딩 스피너 위치 | 스피너를 목록 맨 위(24pt 아래) → **빈 화면 아이콘 자리**(`LoadingBlock`)로. 빈 언어면 같은 자리에 아이콘이 뜸 | A |
| 27 | (12/13 15시) 설정 학습 언어 목록에서 순서 바꾸기 → 홈·저장 목록 등 다른 화면 언어 순서에도 | §12-C #5와 같은 것 — `user_languages.position`(v2)에 저장, 홈 언어 시트·저장 목록 칩·설정이 이 순서. **순서 4에서**(v2 클라우드 적용 필요) | C |
| 28 | (12/13 15시) 분석 3~12초가 김 — Vercel로 줄일 수 있나? | **Vercel로는 안 줄어듦**(시간 대부분이 Haiku 생성). **12/13 16시 결정: ① 첫 AI 문제 생성을 analyze에서 빼서 저장 뒤 백그라운드로 ② analyze effort high → medium** — §14.7 순서 3(`extract_v2`)에 합침 (아래 G #28) | G |
| 29 | (12/13 15시 40분) 6-5 퀴즈 완료 화면에서 '오늘 퀴즈 끝 · 오늘 본 표현·만든 문장' / '틀린 문제 · 작문 피드백' / '오늘 본 표현' 세 덩어리가 구분이 안 됨 — 구분선·블록·간격 중 디자인 원칙으로 결정 | **간격 + 섹션 제목**(블록·구분선 안 씀). 원칙 2(기본 컴포넌트)와 9-5 설정의 '그룹 간격 넓힘' 결정과 같은 방식 (아래 B) | B |
| + | (같은 스크린샷) 홈 탭 배지에 **'0'** 이 보임 | 0이면 배지를 그리지 않기 | A |

### A. 버그 (먼저)

**#4 저장 목록 `[object Object]` — 원인 확인 (12/13 클라우드 API 로그)**
- 앱의 `GET /rest/v1/expressions?select=…,senses(…,cards(…)),contexts(sentence,saved_at)` 요청이 **전부 400** (06:42~06:46, en·es 둘 다). 홈 '최근 저장'도 같은 select라 같이 실패하는데, 홈은 `catch`에서 빈 목록을 보여줘서 안 드러났음.
- 원인: `contexts`에는 `expressions`로 바로 가는 FK가 없음 (`(sense_id, expression_id, user_id) → senses` 복합 FK만). PostgREST는 FK가 있어야 `expressions → contexts`를 임베드함.
- 고침: select를 `senses(…, cards(…), contexts(sentence, saved_at))`로 바꾸고 앱에서 표현 단위로 펼침. **DB 변경 없음** — senses 복합 FK가 이미 `expression_id` 일치를 보장해서 FK를 더 달 필요가 없음. 표현 상세(`lib/library.ts` 213행 `contexts(id, sense_id, …)`)도 같은 형태라 같이 고침.
- `[object Object]`: supabase-js의 PostgrestError는 `Error` 인스턴스가 아니라서 `e instanceof Error ? e.message : String(e)`가 객체를 그대로 문자열로 바꿈. `errorMessage(e)` 헬퍼로 `.message`를 꺼냄 (같은 패턴 8곳).
- 재발 방지: `smoke-capture.sh`에 앱이 쓰는 목록·상세 select를 그대로 한 번씩 호출하는 단계 추가 (CI `supabase` 잡에서 같이 돎).

**홈 탭 배지 '0'**: `NativeTabs.Trigger.Badge hidden={attentionCount === 0}`가 적용 안 되는 것으로 보임 → 0이면 `Badge`를 렌더하지 않음.

**#20 검토 목록에서 누를 때 '삭제'가 비쳐 보임 (12/13 추가)**
- 원인: `review.tsx`의 각 항목은 `ReanimatedSwipeable`로 감싸져 있고, 밀어서 나오는 '삭제' 버튼(`renderRightActions`, 검정 `c.inverse` 바탕)은 **카드 바로 뒤에 깔려 있다가** 밀면 드러나는 구조. 그런데 `Card`(`components/ui.tsx` 410행)의 눌림 표시가 `pressed && { opacity: 0.6 }`이라 누르는 순간 카드 전체(바탕 포함)가 60% 불투명 → 뒤의 '삭제' 버튼이 비침
- 고침: `Card`의 눌림 표시를 투명도 대신 **바탕색 변화**로 — outline·strong은 `pressed`일 때 `backgroundColor: c.fill`, fill은 `c.fill2`(다크)·한 단계 진한 회색(라이트). 카드가 항상 불투명해서 뒤에 뭐가 있어도 안 비침. `Card onPress`를 쓰는 다른 화면도 같이 바뀌지만 모양은 iOS 목록 행 눌림과 같아서 그대로 두어도 됨
- 다른 방법(덜 추천): Swipeable 안에 `c.bg` 바탕 `View`를 한 겹 넣어 가림 — 고치는 곳은 한 곳이지만, 카드 모서리 밖 사각형이 바탕색으로 덮여 다크 모드·시트 위에서 다시 어긋날 수 있음
- 확인: 시뮬레이터 검토 목록에서 항목을 길게 눌러도 '삭제'가 안 보임(라이트·다크), 왼쪽으로 밀면 '삭제'가 정상으로 나옴

**#21 홈 언어 바꿀 때 '오늘의 퀴즈' 블럭 높이가 바뀌어 아래가 움직임 (12/13 추가)**
- 원인: 언어를 고르면 `setQuiz(null)`로 로딩 상태가 되는데(`app/(tabs)/index.tsx` 204행), 로딩 중엔 두 줄 대신 **스피너 하나**(약 36pt)만 그림 → 숫자가 오면 '20문제'(34) + '복습 · 새 카드'(19) 두 줄(약 57pt)로 바뀜. 블럭이 ~21pt 줄었다가 다시 늘어나서 아래 '학습 시작'·입력창·최근 저장이 한 번 올라갔다 내려옴. 빈 상태('오늘은 쉬어요' 27 + 위아래 여백 8 + 19)도 58pt라 1pt 다름
- 고침 (요청대로 자리 잡아두기): 로딩·숫자·빈 상태 모두 **같은 두 줄 틀**에서 글자만 바꿈
  - 로딩: 1줄 `–문제`(bigNumber, hint 색) + 2줄 `복습 – · 새 카드 –`(hint 색). 스피너는 없앰 — 자리와 모양이 그대로라 "불러오는 중"이 충분히 보임(원칙 2)
  - 빈 상태: 1줄도 bigNumber와 같은 줄 높이(34)로 맞춰 `marginVertical` 없앰
  - 두 줄을 감싼 `View`에 `minHeight: 57`을 둬서 글꼴 크기(다이내믹 타입)가 달라도 상태끼리 높이가 같게
  - 로딩 중 '학습 시작'은 지금처럼 비활성 — 버튼 자리는 원래 안 움직임
- 하지 않는 것: 이전 언어 숫자를 흐리게 남겨두는 방식(stale-while-revalidate)은 잠깐이지만 **다른 언어의 숫자**가 보여서 헷갈림(원칙 3) → 안 씀
- 같은 문제가 덜한 곳: '최근 저장'도 스피너 → 목록으로 바뀌지만 화면 맨 아래라 위 블럭은 안 움직임 → 그대로 둠
- 확인: 시뮬레이터 홈에서 EN ↔ ES를 여러 번 바꿔도 입력창·최근 저장 제목 위치가 그대로(화면 녹화로 확인), 퀴즈 0문제 언어 ↔ 있는 언어 사이도 같음

**#23 뜻 2개를 저장하면 'N번 저장함'이 2 (12/13 추가)**
- 원인: 'N번 저장함' = 표현에 달린 `contexts` 행 수(schema.md D4, `lib/library.ts` `savedCount`). 그런데 `apply_confirm`(rpc_v1 86·120행)은 **체크한 뜻마다** `contexts`를 1행씩 넣음 → 캡처 1번에 뜻 2개를 고르면 같은 문장·같은 `capture_id`로 2행 → '2번 저장함'. 저장 목록 정렬 '다시 본 순'도 같은 값이라 같이 틀어짐
- 같이 드러난 문제: 문맥에서 쓰이지 않은 '다른 뜻'에도 **원문 문장이 문맥으로 붙고**, `buildQuizItems`가 그 문장으로 빈칸·작문 문제(`uses_context: true`)를 만듦 → 예: transparency '투명함(물체가 비치는 성질)' 뜻 퀴즈에 '정보 공개' 문장이 나옴. 5-2 의도('예문 없이 저장', #22)와도 다름
- 고침 ① 세는 법 (앱만, DB 변경 없음): 'N번 저장함' = **표현의 문맥을 캡처 단위로 묶은 수** — `count(distinct coalesce(capture_id, id))`. `LIST_COLUMNS`·상세 select의 `contexts(…)`에 `capture_id` 추가, `savedCount`를 Set으로. 기존 데이터도 바로 맞게 나옴. 재저장으로 기존 뜻 2개가 한 캡처에서 같이 걸려도 1번. `schema.md` D4 문구를 "캡처 단위 문맥 수"로 갱신
- 고침 ② 다른 뜻엔 문장 안 붙임 (마이그레이션 v2에 같이, 순서 3): `confirm.ts`가 뜻마다 `in_context`(후보 `senses[index].in_context`, 직접 입력·재저장 뜻은 true)를 넘기고, `apply_confirm`은 `in_context=false`인 새 뜻의 `contexts.sentence`를 **null**로(행은 남겨서 출처·`capture_id`는 유지 → ①로 세도 1번). 그 뜻의 문제는 플래시카드·AI 예문 문제만(`buildQuizItems`에 sentence null)
- 기존 데이터: 팀원 테스트 데이터뿐이라 v2에서 `candidates.senses`의 `in_context=false`로 저장된 뜻의 문맥 문장을 null로, 그 문맥을 쓰는 `quiz_items`는 삭제(다음 문제는 백그라운드 생성이 채움)
- 확인: 뜻 2개 체크 저장 → 표현 상세 '1번 저장함', 같은 표현을 다른 문장으로 다시 저장 → '2번'. 다른 뜻 퀴즈에 원문 문장이 안 나옴. DB 테스트(`tests/db/rpc_v1.sql`)에 같은 경우 추가

**#11 홈 스크롤**
- 목표 동작: 끝에서 조금 더 당겨졌다가 돌아오는 **iOS 기본 바운스**(`bounces` 기본값). 끝 아래로 빈 공간이 계속 보이면 안 됨. 내용이 화면보다 짧으면 거의 안 움직임(`alwaysBounceVertical` 기본 false 유지).
- 원인은 시뮬레이터에서 확인. 후보: NativeTabs가 탭 막대 높이만큼 inset을 자동으로 넣는데 `Page`(`components/ui.tsx`)가 `paddingBottom`을 또 줌 / `automaticallyAdjustKeyboardInsets`가 키보드 없을 때도 inset을 남김.
- 최근 저장: 지금 3개 → **5개 + 아래 '전체 보기 →'(저장 목록 탭으로)**. 홈은 요약이라 그 이상은 저장 목록에서 봄. Pro Max에서 한 화면 + 약간의 스크롤 정도.

### B. 문구 · 작은 화면

- **#8** 설정 > 로그인 sub: "익명 (기능 준비 중)"
- **#12** `LANGUAGES`에 `flag` 추가 → 홈 언어 칩 "🇺🇸 EN ▾", 언어 시트·저장 목록 칩·설정 학습 언어에도 같이. §8의 홈 '국기 크게' 결정과 맞음. 영어(🇺🇸/🇬🇧)·스페인어(🇪🇸/🇲🇽)처럼 갈릴 수 있지만 MVP는 고정
- **#5 문구** 설정 학습 언어 시트에서 고른 언어는 모두 "공부 중" (sub: "English · 공부 중")
- **#4 빈 화면** `EmptyState` 컴포넌트: 세로 가운데에 SF Symbol(`books.vertical`, `expo-symbols` 이미 있음) 72pt 옅은 회색(#d9d9d9 정도) + "아직 저장한 표현이 없어요" + 캡션 "다른 앱에서 공유하면 여기에 모여요". 검색 결과 없음은 `magnifyingglass` + "찾는 표현이 없어요". 검토 목록·홈 최근 저장의 빈 상태도 같은 컴포넌트
- **#3 0-5 영상 칸** 블록을 펼치면 설명 아래에 영상 칸(세로 화면 녹화라 높이 ~280, radius 12). 파일이 없으면 회색 플레이스홀더 "사용법 영상 준비 중". 파일은 `assets/onboarding/{text,screenshot,in-app}.webp`
  - 만드는 법: 공유 확장을 시뮬레이터에서 확인한 뒤 `xcrun simctl io booted recordVideo` → ffmpeg로 **애니메이션 WebP**(가로 480, 12fps, 파일당 1MB 이하 목표). GIF도 되지만 같은 화질에 몇 배 큼
  - 블록 세 개 중 하나만 펼치므로 영상도 한 번에 하나만 재생

- **#22 5-2 표현 고르기 문구 (12/13 추가)** — `app/capture/[id].tsx` `CandidateRow`
  - 원인: 와이어프레임 v3(`docs/design/wireframe-v3.md` 597·600행)의 개발 메모 문구를 그대로 옮김. `docs/questions.md` [F5] "개발 메모 같은 문구" 항목과 같은 건 → 이걸로 처리
  - **뜻 행 sub-text**: '문맥 뜻 · 추천 (기본 체크)' → **'이 문장에서 쓰인 뜻'**, '출처 없이 저장 (단어 단독 추가처럼)' → **sub-text 없음**(뜻 한 줄만). '이미 저장된 뜻'은 유지. 기본 체크라는 건 체크 표시로 이미 보임 → 설명 불필요(원칙 2)
  - **'그대로 저장하면 추천 뜻만 저장돼요'** 줄 삭제 — 펼친 카드 아래 여백은 `paddingVertical`로 맞춤
  - **후보 행 sub-text**: 지금은 펼치면 `numberOfLines`가 풀려 '명사 · 1. 투명성 (정보가 숨김없이 공개되어 있는 상태) — 뜻 2개'가 두 줄로 넘어감 → **펼침과 상관없이 항상 한 줄**. 품사·첫 뜻 부분만 끝을 '…'로 줄이고, 다의어면 오른쪽에 **'뜻 2개'를 고정**으로 붙여서 잘리지 않게 (`flexDirection: 'row'` — 앞 `Text`는 `flex: 1, numberOfLines: 1`, 뒤 `Text`는 `flexShrink: 0`). 예: `명사 · 1. 투명성 (정보가 숨김없…  뜻 2개`. 구분자 ' — '는 빼고 간격으로
  - 확인: 시뮬레이터에서 뜻 2개 이상인 후보를 펼쳤다 접었다 해도 행 높이가 그대로, SE 너비에서도 '뜻 N개'가 보임
  - 같이 고칠 문구(같은 questions 항목): 5-4 시트 '숨긴 표현에서 먼저 찾고(일치 검색), 없으면…' → '후보에 없는 표현을 적어 주세요'

- **#29 6-5 결과 화면 덩어리 구분 (12/13 15시 40분)** — `app/quiz.tsx` 결과 화면
  - 원인: `Page` 내용 간격이 전부 16으로 같고, 섹션 안 `gap: 4`·행 구분선(`divider`)이 섹션 사이보다 더 눈에 띔 → '만든 문장 0개' 바로 아래 '틀린 문제' 제목이 붙어 보이고, '오늘 본 표현' 두 행 사이 선이 오히려 가장 큰 경계처럼 보임
  - **결정: 간격 + 섹션 제목.** 판단 근거(§ 판단 원칙)
    - 원칙 2 '기본 컴포넌트' — 새 컴포넌트 없이 간격 값만 바꿈. 설정(9-5)도 '그룹 제목 + 그룹 간격 넓힘'(§8)으로 같은 문제를 풀었음 → 앱 안에서 같은 모양
    - **구분선은 안 씀**: 행 구분선과 같은 굵기·색이라 섹션 경계와 행 경계가 똑같아 보임(지금 문제의 원인)
    - **블록(회색 카드)은 안 씀**: 위 체크 아이콘 칸이 이미 `fill` 블록이라 블록이 세 개 쌓이면 무게가 같아지고, 설정·저장 목록 등 다른 목록 화면과도 달라짐. 간격으로 부족하면 그때 iOS inset grouped(섹션마다 `fill` 둥근 블록)로 올림
  - 값 (8pt 격자): 요약(제목·숫자) → 첫 섹션 **32**, 섹션 → 섹션 **32**, 섹션 제목 → 첫 행 **8**(지금 4). 섹션 안 행 사이 구분선은 유지(섹션 안에서만 보이므로 경계와 헷갈리지 않음). 섹션 제목은 지금 `label`(13·700·sub) 그대로
  - 구현: 결과 화면만 `contentStyle={{ gap: 32 }}` + 요약 `View`는 `gap: 8` 유지, 섹션 `View`는 `gap: 8`. 다른 화면 간격은 안 건드림
  - 같이: '틀린 문제' 행 sub에도 **뜻**을 붙임('플래시카드 · 다시' → '간신히, 겨우겨우 · 플래시카드 · 다시') — 같은 표현의 뜻이 여럿이면 어느 뜻을 틀렸는지 지금은 알 수 없음. 플래시카드 앞면 문제는 `questions.md` [F6] '단어만 보고 뜻을 어떻게 맞추나'
  - 확인: 시뮬레이터에서 틀린 문제 있음·없음, 오늘 본 표현 1개·여러 개, SE·Pro Max, 라이트·다크 스크린샷

### C. 설정을 계정(DB)에 저장 + 언어별 레벨·순서 — 마이그레이션 v2 `(high)`

**왜 지금 DB로 (#10):** 기기에만 있는 설정은 `lib/prefs.tsx`의 학습 언어 목록·출제량·쉬운 단어 가리기. Supabase는 익명 계정에 이메일·Apple 로그인을 **연결**하면 같은 user id가 유지돼서, 지금 DB에 넣어두면 정식 로그인 후에도 그대로 이어지고 다른 기기에서도 복구됨. 언어별 레벨(#1·#6)도 어차피 DB 칸이 필요해서 한 번에.

**마이그레이션 v2 (초안 — 확정 후 `docs/schema.md`에 반영)**
```sql
create table public.user_languages (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lang       text not null,
  level      text not null default 'A1' check (level in ('A1','A2','B1','B2','C1','C2')),
  position   smallint not null default 0,          -- 설정에서 정한 순서 (홈 언어 칩·저장 목록 칩 순서)
  created_at timestamptz not null default now(),
  primary key (user_id, lang)
);  -- RLS: 본인 행만 select·insert·update·delete

alter table public.profiles
  add column quiz_size smallint not null default 20 check (quiz_size between 5 and 30 and quiz_size % 5 = 0),
  add column hide_easy boolean  not null default true;

-- notification_settings 모양 변경 (기존 행 옮기기 포함)
--   전: {enabled, skipped, study_time, nudge_time, quiet: ["23:00","08:00"]}
--   후: {enabled, skipped, auto_time: true, times: ["08:00", ...], nudge_time: "21:00", quiet: null | ["HH:MM","HH:MM"]}
--   study_time이 있던 행은 times = [study_time]

-- 기존 사용자: profiles(target_lang, level) → user_languages 1행
```
- `profiles.target_lang`은 "지금 보고 있는 언어"로 그대로 둠 (홈 칩에서 바꿈). `profiles.level`은 v2에서 안 쓰고 다음 정리 때 삭제
- `analyze`: 레벨을 `user_languages`에서 **캡처의 언어**(`captures.lang`)로 찾고, 없으면 `profiles.level`
- 앱: `prefs.tsx`의 세 값을 `profile`(+ `user_languages`)로 옮기고, 기기에 남아 있던 값은 첫 실행 때 한 번 DB로 올림
- **v2에 같이 넣는 것 (12/13 4차, §13.3):** `llm_calls`·`llm_prices`·`app_settings` 테이블, `admin` 스키마, `cards`·`review_logs` 직접 쓰기 권한 회수(+ `add_sense` security definer로)
- **v3로 따로 (12/13 5차, §14):** 분석 출력 형식·`grammar`·`reading`·FK 단순화·쓰기 권한 추가 회수. v2는 그대로 두고 클라우드에 v2·v3를 한 번에 적용

**화면**
- **0-2 (#1)**: 0-1에서 고른 언어마다 한 화면씩. 제목 "영어 수준은 어느 정도인가요?", 목록(입문·초급·중급·고급·잘 모르겠어요)은 그대로. 상단 "2/5"는 유지, 뒤로가기는 앞 언어로. 언어마다 선택해야 '다음' 활성 — 한 화면에 여러 언어를 넣는 것보다 헷갈리지 않음(원칙 3)
- **설정 레벨 (#6)**: 행 sub "영어 중급 · 스페인어 입문" → 시트 위에 언어 칩(국기), 아래 레벨 목록. 고르면 바로 저장
- **설정 학습 언어 (#5)**: 고른 언어가 위에 순서대로(왼쪽 ≡ 핸들로 이동), 안 고른 언어는 아래에. 1개 이상 유지. 지금 언어를 해제하면 목록 첫 번째로 바뀜
  - 순서 바꾸기 구현: ① `@expo/ui` SwiftUI `List`의 기본 이동(편집 모드 핸들, iOS 표준 모양, 새 네이티브 모듈 없음) 지원 여부 먼저 확인 ② 안 되면 `react-native-reorderable-list` 또는 `react-native-draggable-flatlist` (둘 다 이미 있는 reanimated·gesture-handler 기반 — reanimated 4.7 호환 확인). 핸들만 잡으면 끌리게(길게 누르기 없음)

### D. 알림 시간 (#2·#7)

- **이름**: 설정 '알림 받지 않을 시간 · 시간 추가' → **'알림 시간'**. 0-4 '알림 시간 추가'도 같은 시트. 0-4 문구 "밤 23:00–08:00에는 알림을 보내지 않아요"는 삭제
- **'알림 시간' 시트**
  - 첫 줄 **"최근 공부한 시간대 (자동)"** — 기본 켬, sub에 지금 계산값 "보통 20:30쯤". 계산은 지금 로직 그대로(최근 퀴즈 완료 7번 중앙값, 30분 단위, 기록 없으면 20:00)
  - 그 아래 직접 추가한 시간들 — 행을 누르면 time picker, 삭제는 스와이프 또는 −, 맨 아래 '+ 시간 추가'. **직접 추가는 5개까지** (iOS 로컬 알림 대기 64개 한도: 7일 × 하루 6개 + 재촉 2개 = 44개)
  - 자동을 끄고 직접 추가한 시간도 없으면 '복습 알림' 토글을 끈 것과 같다고 안내
  - 21시 재촉(그날 공부 안 했을 때)은 지금처럼 유지
  - 같은 날 여러 번 울리면 표현은 날마다·회차마다 다르게, 그날 퀴즈를 끝내면 그날 남은 알림은 취소(지금 규칙과 같음)
- **time picker**: ① `@expo/ui` SwiftUI DatePicker(시간만, 이미 의존성) ② 안 되면 `@react-native-community/datetimepicker`. 5분 단위
- **'알림 받지 않을 시간' (#7)**: 설정에 **따로 한 줄** "알림 받지 않을 시간 · 없음 >". 기본 **없음**. 켜면 시작·끝 time picker 2개. 그 사이에 걸리는 알림은 끝나는 시각으로 미루고(지금 `outOfQuiet`), 재촉은 그날 건너뜀. iOS 집중 모드와 겹치는 기능이라 MVP는 이 정도로
- **나라별 시간대 (#2) — 위치 기반은 필요 없음**
  - 로컬 알림은 기기 시계 기준으로 예약돼서, 나라를 옮기면 기기 시간대를 따라감. 시간은 "20:30" 같은 벽시계 시간으로 저장하고, 앱을 열 때마다 전부 다시 예약(이미 그렇게 함) → 시간대가 바뀌면 다음에 앱을 열 때 맞춰짐
  - 서버용(나중의 원격 푸시·통계)으로 `profiles.timezone`을 앱 열 때 기기 값(`Intl.DateTimeFormat().resolvedOptions().timeZone`)으로 갱신. 지금 서버에서 timezone을 쓰는 곳은 없음
  - 위치 권한은 요청 화면이 하나 더 늘고 거절도 많아서 얻는 게 없음

### E. 출제량 슬라이더 (#9)

- 범위 **5~30, 5 단위 (6칸)**, 기본 20 그대로(기존 10·20·30 값도 유효). 라벨 '적게·보통·많이' 대신 오른쪽에 "20문제"
- 움직임 — 추천: **① `@expo/ui` SwiftUI Slider(step 5)**. iOS 기본 슬라이더라 드래그가 가장 매끄럽고, 칸에 맞춰 끊어지며 움직임(iOS 설정 앱 글자 크기 슬라이더와 같은 방식). 칸을 지날 때 가벼운 햅틱(`expo-haptics` 추가)
- 끊어지는 게 어색하면 ② gesture-handler + reanimated로 직접 — 손가락을 부드럽게 따라가고 놓을 때 가까운 칸으로 스냅
- 값은 손을 뗄 때 한 번 저장 (드래그 중 DB 쓰기 없음)

### F. 다크 모드 가독성 (#13)

**지금 다크 팔레트 점검** (`components/ui.tsx` DARK, WCAG 대비 계산 — 글자 4.5:1, 입력창·카드 테두리 3:1이 기준)

| 토큰 | 지금 값 | 검정 바탕(#000) | 카드(#1c1c1c) 위 | 판단 |
| --- | --- | --- | --- | --- |
| text | #f2f2f2 | 18.8 | 15.2 | 괜찮음 |
| sub | #a3a3a3 | 8.3 | 6.8 | 괜찮음 |
| hint (플레이스홀더·캡션) | #7a7a7a | 4.9 | **4.0** | 카드·입력창 안에서 흐림 |
| line (입력창·카드·칩 테두리) | #3d3d3d | **1.9** | **1.6** | 테두리가 거의 안 보임 |
| divider (리스트 구분선) | #2a2a2a | **1.5** | **1.2** | 행 구분이 안 됨 |

그 밖에
- 서버 연결 실패 화면(`app/_layout.tsx` 112·113행)의 `<Text>`에 색이 없음 → 다크에서 **검은 바탕에 검은 글씨**
- 공유 시트(`targets/share/ShareSheet.tsx` 237·238행)는 팔레트를 따로 복사해 씀 → 같이 안 바꾸면 앱과 시트가 달라짐

**바꿀 값** (iOS 시스템 다크 색 기준 — 원칙 2 "OS 기본")

| 토큰 | 지금 → 바꿀 값 | 검정 / 카드 위 대비 |
| --- | --- | --- |
| bg | #000000 그대로 (iOS 기본 바탕) | — |
| fill (카드·입력창 바탕) | #1c1c1c → #1c1c1e | — |
| fill2 (새로 — 시트 위 카드·눌림) | #2c2c2e | — |
| sub | #a3a3a3 → #b3b3b3 | 10.0 / 8.1 |
| hint | #7a7a7a → #8f8f8f | 6.5 / 5.3 |
| line | #3d3d3d → #636366 | 3.5 / 2.8 |
| divider | #2a2a2a → #38383a (iOS 구분선) | 1.8 / 1.5 (구분선은 장식이라 3:1 대상 아님) |

- 바텀시트 바탕은 `fill`(#1c1c1e)로 올리고, 시트 안 카드·선택 행은 `fill2` — 지금은 시트와 그 안 카드가 같은 색이면 구분이 안 됨
- `ShareSheet.tsx` 팔레트를 `ui.tsx` 값과 같게 맞추고, 두 파일에 "바꾸면 같이" 주석
- **대비 테스트 추가**: 팔레트 값으로 대비를 계산해서 text·sub·hint ≥ 4.5(bg·fill 위), line ≥ 3(bg 위)을 확인하는 단위 테스트 — 나중에 색을 바꿔도 다시 흐려지지 않게
- 확인: 시뮬레이터 Features → Toggle Appearance(⌘⇧A)로 화면마다 라이트·다크 스크린샷 (온보딩 5, 홈, 저장 목록·상세, 검토, 퀴즈 4종, 설정 + 시트들, 공유 시트)
- 라이트 모드도 같은 문제가 있음: hint #9e9e9e는 흰 바탕에서 2.7:1, 입력창 테두리 #cccccc는 1.6:1. 이 값은 Figma 와이어프레임 색 그대로라 바꿀지는 확인 필요 (아래 "확인할 것" 6). 바꾼다면 hint #767676(4.5:1), 입력창 테두리 #949494(3:1)

### G. 토스트 위치 (#14) · 분석 실패 (#15)

**#14 토스트가 탭 막대에 가려짐**
- 원인: 홈 토스트가 `bottom={24}`(`app/(tabs)/index.tsx` 100행)로 화면 맨 아래에 붙는데, iOS 26 NativeTabs의 떠 있는 탭 막대(약 83pt)가 그 위를 덮음. 홈 입력창에 쓰고 보낼 때는 **키보드도 올라와 있어서** 아래쪽 토스트는 두 겹으로 가려짐
- 같은 문제가 생길 곳: 홈 '보냈어요'(지금 가려짐), 검토 목록 '저장했어요 · N개'(`review.tsx`, `bottom={40}` — 탭 막대는 없지만 홈 인디케이터 바로 위라 빠듯함). `Alert.alert`(설정 알림 꺼짐, 표현 삭제 확인)는 OS 창이라 문제없음
- 고침: **화면 위쪽 토스트**(상태 표시줄·Dynamic Island 아래 `insets.top + 8`, 위에서 살짝 내려오고 2.2초 뒤 올라감). 탭 막대·키보드·하단 버튼과 겹치지 않음
  - `ToastProvider`를 루트(`app/_layout.tsx`)에 하나 두고 `useToast().show('보냈어요')`로 어디서든 띄움 → 화면마다 `<Toast bottom=…>`를 따로 놓는 지금 방식 없앰
  - 종류: 성공(초록 점) / 실패(빨간 점) — 지금은 항상 초록 점
  - 화면을 옮겨도(예: 저장 → 목록으로 돌아감) 루트에 있어서 끊기지 않음
- 확인: 홈에서 키보드가 올라온 채로 '보냈어요', 검토 저장 후 '저장했어요', 작은 화면(SE)·Pro Max

**#24 토스트를 다시 아래로 (12/13 추가, #14 결정 변경)**
- 현우 의견: 위쪽 토스트보다 **하단이 나음**, 탭 막대에만 안 가리게. 위쪽은 Dynamic Island·상단 바와 붙어 눈에 덜 띄고, 방금 누른 버튼(하단 저장·보내기)과 멀어서 결과를 놓치기 쉬움
- 바꿀 동작: `ToastProvider`(루트 하나, `useToast().show()`)는 그대로 두고 **위치만** 아래로. 토스트 아래쪽 = 아래 셋 중 가장 높은 것 + 8pt
  - 탭 화면: 탭 막대 위 — `Page inTab`이 탭 막대 높이를 토스트에 알림(`useToastInset` 같은 작은 hook). NativeTabs는 높이를 주는 API가 없어 **시뮬레이터에서 잰 값을 상수로**(iOS 26 떠 있는 탭 막대, SE·Pro Max 둘 다 확인)
  - `footer`가 있는 화면(5-2 '선택한 N개 저장', 퀴즈 '다음' 등): footer 위 — `Page`가 footer 높이를 `onLayout`으로 재서 알림
  - 키보드가 올라와 있으면 키보드 위 — `Keyboard` `keyboardWillShow/Hide` 높이 (홈 입력창에서 '보냈어요'가 이 경우)
  - 아무것도 없으면 `insets.bottom + 8` (홈 인디케이터 위)
- 애니메이션: 아래에서 살짝 올라오고 2.2초 뒤 내려감. 성공·실패 점(G)은 유지
- 확인: 홈 키보드 올라온 채 '보냈어요'(키보드 바로 위), 키보드 내린 홈(탭 막대 위), 검토 저장 후 '저장했어요'(홈 인디케이터 위), SE·Pro Max

**#28 분석 시간 3~12초 (12/13 고난도 14문장: 단어 하나 3초, 문장 6~12초)**
- Vercel로 옮겨도 거의 그대로: 시간은 Anthropic 쪽 생성 시간이 대부분. 우리 함수 → Anthropic 왕복은 한 번에 0.2초 안팎이라 호스팅 위치로 줄일 수 있는 건 1초 미만. Vercel 기본 리전(미국 동부)은 오히려 서울 DB와 멀어짐. 공유는 202로 바로 닫혀서 사용자가 기다리는 건 앱 안 입력·검토 목록뿐 (§3.3 결정 그대로)
- **12/13 16시 결정 (현우): ①·② 둘 다 함.** ③ 시스템 프롬프트 캐시는 효과가 작아 보류
- **① 첫 AI 문제를 저장 뒤 백그라운드로**
  - analyze(`extract_v2`) 출력에서 뜻별 `cloze`·`compose` 씨앗을 뺌 → 후보·뜻·난이도만. 출력 토큰이 줄어 검토 목록에 빨리 뜸. `candidates.quiz_seed`는 더 안 채움(칸은 다음 정리 때 삭제)
  - 저장할 때(`/confirm`, analyze 안의 자동 저장·재저장 모두) 지금처럼 **AI 없이 만드는 문제는 바로**: 플래시카드(a)·저장 문맥 빈칸(b)·저장 문맥 작문(d)
  - 응답 뒤 `EdgeRuntime.waitUntil`로 **AI 예문 빈칸(c)·작문(e) 첫 문제**: 그 저장에서 새로 생긴 뜻을 모아 **Haiku 1회(effort low)**, 뜻마다 c·e 하나씩 → `quiz_items`. 프롬프트 `quiz_items_v1`(새로, `next_item_v1`을 여러 뜻용으로), `llm_calls.fn = 'next_item'`
  - 같이 하면 좋은 것: 이 호출에서 뜻마다 예문 1개를 같이 받아 플래시카드 앞면 예문으로 (`docs/questions.md` [F6] 플래시카드 예문 추천안 ②, 추가 호출 없음)
  - 실패하면 AI 문제만 없음 — a·b·d는 이미 있고, 다음 `next_item`이 채움. 저장 응답은 그대로 빠름
  - 저장 직후 바로 퀴즈를 열면 c·e가 아직 없을 수 있음(몇 초) → 그날 문제는 a·b·d로 나옴. 받아들임
- **② analyze effort high → medium** (뜻 매칭 보조는 low 그대로)
  - 상수 한 줄이라 되돌리기 쉬움. `eval-hard-words.sh`(14문장, 결과 `docs/questions.md` [analyze] 품질)와 팀원 30개로 high·medium을 비교해서 **놓친 단어·틀린 뜻이 늘면 high로 되돌림**
- 측정: `_shared/llm.ts`가 `llm_calls.latency_ms`·토큰을 기록(§13.6 순서 2) → 바꾸기 전·후 analyze 시간 비교. 목표: 문장 하나 **5초 이하**
- 순서: §14.7 순서 3(`extract_v2`·`analyze`·`confirm`·`grade`)에서 같이. 측정을 위해 §13.6 순서 2(`llm.ts` 기록)를 그 앞에

**#15 표현을 입력하면 '실패' — 코드 버그 아님, API 키 문제 (12/13 확인)**
- `captures` 최근 4건 모두 `failed`. 06:53·06:54 2건은 `llm_http_401`, 함수 로그에 Anthropic 응답 `authentication_error: invalid x-api-key`. 05:08 2건은 키가 없을 때(`llm_missing_api_key`)
- 할 일: Claude Console → API Keys에서 새 키 → `supabase secrets set ANTHROPIC_API_KEY=… --project-ref ckddkgjnajlcccfidyok` + 로컬 `supabase/functions/.env` 교체 → 검토 목록에서 실패 항목 '다시 시도'. 재배포는 필요 없음 (§0 체크리스트)
- 참고: 06:53·06:54 입력은 영어 단어 "wireframe"인데 지금 언어가 **스페인어**였음 → 키를 고쳐도 스페인어 표현으로는 거의 안 나올 수 있음. 지금 언어와 다른 언어로 보였을 때의 처리(경고·자동 언어 감지)는 아직 없음 — 필요하면 다음 피드백에서
- 화면 개선: 실패 카드에 이유 한 줄 — `llm_http_401`·`llm_missing_api_key` → "서버 설정 문제로 분석하지 못했어요", 시간 초과·네트워크 → "잠시 뒤 다시 시도해 주세요", 그 밖 → "분석하지 못했어요". 사용자에게 키·코드 이름은 안 보여줌

### H. Figma 댓글 대조 (#16~19)

12/13 jupjup 파일 댓글 전체(스레드 103개, 답글 포함 242개, 해결 처리된 것 없음, 와이어프레임 3 페이지에는 댓글 없음)를 읽고 §8·`wireframe-v3.md`·앱 코드와 맞춰 봤다. 대부분은 §8·§12·§13.5에 이미 있고, **와이어프레임 v3가 댓글 결정과 다르게 그려진 곳**을 앱이 그대로 따라간 4건이 빠져 있었다. 댓글 번호는 Figma 댓글 패널의 `#번호`.

- **#16 0-2 서브텍스트** — 용성 #108 제안 → §8·§13.5 확정 "앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요." 앱(`onboarding.tsx` 100행)과 v3는 "추출할 표현의 난이도에 반영돼요…". 문구만 교체
- **#17 7-2 제목** — 현우 #92 "이미 저장된 표현이에요." + 보조 문구 삭제, 버튼은 은석 답글대로 '확인' 유지(§2 F7). 앱(`capture/[id].tsx` 523행)·v3는 "이미 저장된 내용이에요." + '복습 주기가 초기화됐어요'. 제목 교체, 보조 문구 삭제
- **#18 6-5 결과** — 현우 #91 "플래시카드는 정답/오답 표시가 애매" → 용성 "오늘 본 단어 N개, 오늘 만든 문장 N개" → 현우 "좋습니다"(§2 F6·§8 6-5 확정). 앱·v3는 "20문제 · 정답 17 · 오답 3"
  - 위 줄: "오늘 본 표현 N개 · 만든 문장 N개" (정답·오답 수는 안 보여줌)
  - 목록: '틀린 문제 · 피드백'(은석 #56 "틀린 거 + 피드백") 아래에 **'오늘 본 표현'** 전체(#31 현우·용성 "오늘 배운 거 다시 보기") — 표현을 누르면 9-3 표현 상세
  - 버튼: '한 세트 더 풀기'·'홈으로' 그대로 (#31에서 검토할 표현·저장 목록 버튼은 빼기로 함 — 이미 없음)
  - #31의 "플래시카드에서 고른 다시·어려움·쉬움 고치기"는 FSRS 되돌리기가 필요해서 MVP 제외 (아래 "확인할 것" 10)
- **#19 5-4 직접 입력 뜻 생성** — 은석 #15 "숨긴 표현에서 먼저 찾고 → 없으면 Haiku-low로 뜻 추출", 현우 "일치 검색으로". v3 5-4 문구도 "없으면 뜻을 새로 만들어 후보에 추가". `docs/questions.md`는 "서버 함수가 없어서 사용자가 뜻을 직접 적음"을 기본값으로 둠
  - 서버: 작은 Edge Function `define` — 입력(표현, 원문 문장, 언어, 레벨) → 뜻 1개(뜻·품사·성·난이도·문맥 예문). Haiku 5.5 effort low, `llm_calls`에 기록(§13.3 `fn` 목록에 `'define'` 추가)
  - 앱: 시트에서 '추가' → 일치 검색 → 없으면 `define` 호출(스피너) → 결과를 후보에 추가, 뜻은 사용자가 고칠 수 있게(§13.5 뜻 수정과 같은 연필). 실패하면 지금처럼 뜻 직접 입력으로
  - 이벤트: `review_confirmed{manual_added}` 그대로

**이미 반영돼 있던 것 (확인만)**: 2-4 삭제·2-2 유지(#77), 출제량 슬라이더 5 단위(#5), 9-4 뜻 추가(#45·#102), 9-3 최신 문맥 1개·잘라서 보여주기·저장일(#40·#41), '편집' 용어(#42), 8-2에 개수 대신 streak(#25), 작문 의도 표현은 제출 뒤(#29), 건너뛰기 무제한(#30), 정렬은 드롭다운(#38), 설정 즉시 적용(#57), '다시 시도'(#89), 9-3 '학습 중' 라벨 없앰(#103), 알림 시간 여러 개(#65·#66 → §12-D)

### I. 12/13 확인 답 반영 — 1-3 문장 고르기 · 적응형 레벨

**① F1 1-3 문장 고르기 (Figma #76: "MVP에 넣어 보고 불편하면 수정")**
- 언제 뜨나: 공유된 텍스트가 **2문장 이상이거나 300자를 넘으면** 1-3. 1문장이고 300자 이하면 지금처럼 바로 전송(1-4)
- 화면(공유 시트 안): 원문을 문장 블록으로 나눠 보여줌(노션 블록처럼). 탭하면 선택·해제, 선택한 블록은 검은 테두리 + 오른쪽 원형 체크. 기본 선택은 300자 이하면 전체, 넘으면 없음
  - 아래: "선택 N자 / 300" + '보내기'(0자이거나 300자 넘으면 비활성) + '직접 고치기'(→ 1-3b 편집창에 선택한 문장을 넣어 엶)
  - 1-3b(300자 초과 → 직접 줄이기)는 '직접 고치기'로 가는 화면으로 남김
- 문장 나누기: 줄바꿈 + 문장 부호(`. ! ? … 。 ！ ？`) 뒤 공백 기준 정규식 (확장 JS 엔진의 `Intl.Segmenter` 지원이 불확실해서). 약어(Sr., p. ej.)에서 잘못 끊기는 건 이어서 고르면 되니 허용
- 이미지(F2)·앱 안 추가에는 없음
- 이벤트(데이터 수집이 바뀜 — 원칙 4): `share_selection{sentences_total, sentences_selected, chars, edited}` 1개 추가 → H1 지표에 "1-3에서 취소한 비율, 고른 문장 수" (§13.2 입력 묶음). 불편한지 판단 근거
- 구현: `targets/share/ShareSheet.tsx` (iOS 확장 메모리 고려 — 문장 블록은 텍스트만, 300개 이상이면 앞 300문장만)

**② '잘 모르겠어요' → 적응형 레벨 (Figma #12: "일단 초급으로 두고 적응형으로 바꿔나가죠")**
- 대상: 언어마다 `user_languages.level_auto`. 0-2에서 '잘 모르겠어요'를 고르면 켬(A1에서 시작), 레벨을 직접 고르면 끔. 설정 '레벨' 시트에 언어별 **"자동으로 맞추기"** 토글 — 켜 두면 행 sub에 "자동"
  - 설정에서 레벨을 직접 바꾸면 자동 맞추기는 꺼짐(토글로 다시 켤 수 있음)
- 언제 판단: 퀴즈 세션이 끝날 때 서버에서 RPC `evaluate_level(user, lang)` 1번 (`/grade`의 세션 완료 처리 안)
- 판단 데이터: 그 언어의 **최근 채점 30개** — `review_logs` 중 `judged_by in ('rule','llm')`(플래시카드 자가 평가·재저장 제외), 카드 난이도는 `senses.cefr_level`

| 권장 수치 (12/13 그대로 반영) | 값 |
| --- | --- |
| 최소 데이터 | 채점 20개 이상 (첫 조정은 이것만) |
| 쿨다운 | 두 번째 조정부터: 마지막 변경 뒤 **7일 + 새 채점 20개** |
| 올림 | 최근 30개 정답률 **≥ 85%** 그리고 현재 레벨 이상 난이도 카드 정답률 **≥ 75%**(그런 카드 10개 이상) |
| 내림 | 최근 30개 정답률 **< 50%**, 또는 정답률 < 70%이면서 최근 확정한 후보 20개 중 '쉬운 단어'(`candidates.is_easy`)를 펼쳐 저장한 비율 **≥ 30%** |
| 폭·범위 | 한 번에 한 단계, A1~B2 (화면 4단계 안에서) |

- 수치는 `app_settings`(§13.3)의 `adaptive_level` JSON에 두고 관리자 웹에서 바꿀 수 있게 (코드에 박지 않음)
- 바뀌면: `user_languages.level`·`level_changed_at` 갱신, 이벤트 `level_changed{lang, from, to, reason: 'auto'|'manual'}`(설정에서 직접 바꿀 때도 기록), 다음 앱 열기 때 위쪽 토스트 "영어 레벨을 초급 → 중급으로 바꿨어요 · 설정에서 바꿀 수 있어요"
- 반영 범위: 다음 `analyze`부터 추출 난이도·쉬운 단어 기준, 다음 AI 문제(`next_item`) 난이도. 이미 저장된 카드는 그대로
- DB(마이그레이션 v2, §12-C에 합침): `user_languages`에 `level_auto boolean not null default false`, `level_changed_at timestamptz` 추가 + RPC `evaluate_level`(service_role 전용) + DB 테스트(올림·내림·쿨다운·최소 데이터 경계값)
- 지표: §13.2 콘텐츠 묶음에 "자동 레벨 변경 횟수·방향, 변경 뒤 정답률"

**③ 6-5 플래시카드 평가 고치기 — 제외** (FSRS 되돌리기 필요, MVP 이후)

**Figma 반영:** §12 A~I 중 화면이 바뀌는 것을 Talk to Figma 요청문으로 정리 → `docs/design/figma-changes-12-13.md` (와이어프레임 3 페이지 기준). Figma를 고친 뒤 `wireframe-v3.md`를 다시 뽑는다

### 순서 · 끝났다는 기준

| 순서 | 작업 | 끝났다는 기준 |
| --- | --- | --- |
| 0 ✅ | #15 API 키 교체 (코드 아님, 지금 바로) | 앱에서 표현을 넣으면 `done`, 실패 4건 '다시 시도'로 복구 |
| 1 ✅ 코드 | A 버그 (저장 목록 select·에러 문구·배지·홈 스크롤) + G 토스트 위쪽 이동·실패 이유 표시 | 저장 목록·홈 최근 저장·표현 상세가 실제 데이터로 뜸, 빈 목록에서 에러 없음. 스모크에 목록 select 추가. 토스트가 키보드·탭 막대에 안 가려짐 |
| 2 ✅ 코드 | B 문구·빈 화면·국기·0-5 영상 칸 + F 다크 모드 색 + H #16~18 (0-2·7-2 문구, 6-5 결과) | 시뮬레이터 스크린샷(라이트·다크)으로 확인, 대비 테스트 통과. 6-5에 '오늘 본 표현 N개 · 만든 문장 N개' |
| 2.5 ✅ 코드 | A #20 검토 목록 눌림 시 '삭제' 비침 · #21 홈 언어 바꿀 때 퀴즈 블럭 높이 흔들림 (12/13 추가) | 누르는 동안 '삭제'가 안 보임, 밀면 정상. 홈에서 언어를 바꿔도 아래 블럭이 안 움직임 |
| 2.6 ✅ 코드 | B #22 5-2 표현 고르기 뜻 문구·안내 줄 삭제·후보 행 한 줄 (12/13 추가) | 5-2에 개발 메모 문구 없음, 후보 행이 펼쳐도 한 줄이고 '뜻 N개'가 보임 |
| 2.7 ✅ 코드 | A #23 ① 'N번 저장함' 캡처 단위로 세기 · G #24 토스트 하단(탭 막대·footer·키보드 위) (12/13 추가) | 뜻 2개 저장해도 '1번 저장함'. 토스트가 탭 막대·키보드·하단 버튼에 안 가림 |
| 2.8 ✅ 코드 | B #29 6-5 결과 화면 섹션 간격·틀린 문제 행에 뜻 (12/13 추가) | 요약·틀린 문제·오늘 본 표현이 간격으로 갈라져 보임, 틀린 문제 행에 뜻이 보임 |
| 3 ✅ 코드 · ✅ 클라우드 DB(12/13 17시) | C 마이그레이션 v2 `(high)` + `analyze` 레벨 조회 + §13.3 (`llm_calls`·권한 회수·`admin` 스키마) + #23 ② 다른 뜻 문맥 문장 null | 로컬 DB 테스트(RLS·기존 행 옮기기·권한 회수) 통과, 클라우드 적용, `schema.md` 갱신 |
| 4 ✅ 코드 | C·D 화면 (0-2 언어별, 설정 언어·레벨·알림 시간·받지 않을 시간) | 앱 재설치 없이 설정이 DB에서 다시 불러와짐, 알림 예약 목록이 설정과 맞음 |
| 5 ✅ 코드 | E 슬라이더 | 6칸 이동, 손 뗀 값이 홈 '오늘의 퀴즈' 문제 수에 반영 |
| 6 ✅ 코드 | H #19 `define` 함수 + 5-4 연결 (`llm_calls` 기록이 있어야 해서 순서 3 뒤) | 후보에 없는 표현을 직접 넣으면 뜻이 자동으로 채워짐, 실패 시 직접 입력으로 넘어감, `llm_calls`에 `define` 행 |
| 7 ✅ 코드 | I-② 적응형 레벨: v2에 칸·RPC 포함(순서 3과 같이) + `/grade` 세션 완료에서 호출 + 설정 토글·토스트 | DB 테스트로 올림·내림·쿨다운 경계 확인, 시뮬레이터에서 정답 20개 뒤 레벨이 오르고 토스트 |
| 8 ✅ 코드 | I-① 1-3 문장 고르기 (공유 시트) | 시뮬레이터 Safari에서 여러 문장 공유 → 1-3에서 골라 보내기, 300자 초과 시 보내기 비활성, '직접 고치기' → 1-3b, `share_selection` 이벤트 |

**순서 1·2 진행 기록 (12/13 오후, `feat/feedback-3`)**
- 커밋: `106a045` A·G, `01175c8` B·F·H. 타입체크·린트(공유 시트 기존 에러 `set-state-in-effect`도 고침)·`npm test`(팔레트 대비 7개) 통과
- #4: 클라우드 DB에서 FK 확인(contexts → senses만, contexts → expressions 없음) → `LIST_COLUMNS`·`DETAIL_COLUMNS`를 senses 아래 contexts로. 이 환경에선 supabase.co에 HTTP가 막혀 **실제 REST 호출은 못 해봄** → 스모크 새 단계(`library.ts`에서 select를 읽어 그대로 호출)로 확인
- #11: 탭 화면은 react-native-screens 탭이 ScrollView에 탭 막대 inset을 자동으로 넣어서 `Page` 아래 여백 32 → 16. 끝 아래 빈 공간이 남는지는 **시뮬레이터 확인 필요**
- #14: `ToastProvider`(루트) + `useToast().show(msg, 'success'|'error')`. 네이티브 모달(퀴즈·편집) 위에는 안 보여서 모달 안에서는 쓰지 않음
- F: 팔레트를 `components/palette.ts`로 분리 — 공유 시트도 import(복사본 없앰). 시트·팝업 안은 `inSheet()`로 바탕 sheet·카드 fill2. 대비 테스트가 계획 값의 빈틈을 찾아 **hint를 라이트 #707070, 다크 #959595로**(계획 #767676·#8f8f8f는 카드·시트 안 카드 위에서 4.5 미달). 라이트 line #949494(확인할 것 6 추천안)
- #3: 0-5 블록마다 영상 칸(`GUIDE_VIDEOS`에 `require`만 넣으면 재생), 지금은 '사용법 영상 준비 중'
- #18: 6-5 '오늘 본 표현 N개(뜻 기준 중복 제거) · 만든 문장 N개(작문 중 답을 쓴 것)' + '오늘 본 표현' 목록(누르면 퀴즈 닫고 9-3)
- #20 (`1476fc8`): `Card` 눌림을 투명도 → 바탕색(outline·strong은 `fill`, fill은 새 토큰 `fillPressed` 라이트 #ebebeb·다크 #3a3a3c). 눌림 색을 `style` 뒤에 둬서 검토 카드의 `backgroundColor: c.bg`보다 이김
- #21 (`226f750`): 계획대로 로딩도 '–문제 / 복습 – · 새 카드 –'(hint 색) 두 줄 틀, 빈 상태 제목 줄 높이 34, 감싼 View `minHeight: 57`
- iOS JS 번들(`expo export`)은 이 환경(Linux VM)에서 Metro가 시작 단계에서 멈춰 확인 못 함 → CI app 잡·Mac에서 확인
- #22 (`dfe1161`): 뜻 행 sub-text '이 문장에서 쓰인 뜻'·'이미 저장된 뜻'만(다른 뜻은 없음), 안내 줄 삭제, 후보 행은 앞을 '…'로 줄이고 '뜻 N개' 고정, 5-4 캡션 '후보에 없는 표현을 적어 주세요'
- (12/13 현우 요청) 메인 버튼 다크 모드 (`91c67cc`): 새 토큰 `primary`·`onPrimary`(다크 순백 #fff + 검정 글자, 라이트 #1a1a1a + 흰 글자), 비활성 메인 버튼은 `disabledBg` + hint 글자 — 전엔 다크에서 비활성 '학습 시작'이 짙은 회색 위 검정 글자라 거의 안 보였음. 홈 보내기 버튼도 같게. 대비 테스트 9개(메인 버튼 7:1, 비활성 3:1)
- #23 ① (`7c7da77`): 목록·상세 select의 contexts에 `id, capture_id` 추가, `savedCount` = `capture_id ?? id` Set 크기(표현 상세 '저장함'·정렬 '다시 본 순' 둘 다), `schema.md` D4 갱신. ②(다른 뜻 문장 null)는 순서 3 마이그레이션 v2에서
- #24: 토스트 위치만 아래로 — `Page`가 포커스된 동안 아래 높이를 알림(`useToastInset`: 탭 화면 `insets.bottom + TAB_BAR_HEIGHT(56, 시뮬레이터에서 재고 맞출 것)`, footer 화면은 footer `onLayout` 높이), 키보드는 Provider가 `keyboardWillShow` 높이로 직접. 키보드 + footer면 footer 위. 아래에서 올라오고 내려감
- 순서 3 (`18d2085`): `20261213160000_v2_settings_llm_admin.sql` — 내용은 `schema.md` §7. Postgres 16 + Supabase 흉내(auth·storage·역할)에서 v1 28 + v1 스키마 29 + **v2 44개** 통과, v1 데이터를 넣고 v2를 올리는 백필도 확인. 함수: `analyze` 레벨을 캡처 언어의 `user_languages`에서(테스트 +1), `confirm`이 뜻마다 `in_context`(테스트 +1) → deno 42개 통과
  - 계획과 다르게 한 것: ① 전환기 트리거 `profiles_sync_user_language` 추가 — 순서 4 화면 전까지 앱이 `profiles.level`에 쓰는데 analyze가 `user_languages`를 먼저 보면 설정 변경이 무시돼서 ② `notification_settings`에 `study_time`을 남김(지금 앱이 읽음), 직접 고른 시간이 있으면 `auto_time=false` ③ `evaluate_level` 호출 연결(`/grade`)은 순서 7에서
  - 클라우드 적용 시 바뀌는 데이터(12/13 미리보기): 문맥 문장 1건 null·저장 문맥 문제 2건 삭제(#23 transparency 테스트 데이터), `user_languages` 4행 생성. 적용 뒤 함수 `analyze`·`confirm` 재배포, 대시보드 Exposed schemas에 `admin`
- 시뮬레이터에서 볼 것: 저장 목록·홈 최근 저장·표현 상세가 데이터로 뜨는지, 홈 끝 스크롤, 키보드 올라온 채 '보냈어요' 토스트, 실패 카드 문구, 라이트·다크 스크린샷(온보딩·홈·저장 목록·검토·퀴즈·설정 시트·공유 시트)

**12/13 17시 세션 기록 (Claude, `feat/feedback-3`, 커밋 `9215175`~)** — §12 순서 2.8·4~8, §14.7 순서 1~4, §13.6 순서 2~5를 한 번에
- 확인한 것: DB 테스트 **162개**(v1 rpc 28 · v1 스키마 32 · v2 44 · v3 44 · admin view 14, Postgres 16 + Supabase 흉내에서 마이그레이션 5개 전부 적용 후), v1·v2 데이터를 넣고 v3를 올리는 이전도 확인(article → grammar, 후보 cefr·article → senses jsonb, 전각 표현 norm_key 재계산). deno **64개**(fmt·lint·check 포함). 앱 `tsc`·`expo lint`·`npm test` **19개**·**iOS JS 번들**(`expo export`, 1970 모듈 — 이 환경에선 Metro가 멈추지 않음). 관리자 웹 `tsc`·`eslint`·`next build`, 번들에 secret 키 없음
- 못 한 것: 시뮬레이터(이 환경에 Xcode 없음), 로컬 Supabase 스택 스모크(Docker 데몬 없음 — CI `supabase` 잡이 돌림), 실제 Haiku 호출(supabase.co·api.anthropic.com 막힘), 관리자 웹 실제 로그인
- §14 v3 (`20261213180000_v3_lang_fk.sql`): 계획대로 + ① **`llm_calls` 비용을 DB 트리거가 계산**(`llm_calls_set_cost`, 가격표는 한 곳) ② `llm_budget_status()` RPC(오늘 서울 합계·상한) ③ `complete_quiz_session`이 **`evaluate_level`을 부르고 결과를 같이 돌려줌**(앱이 세션 완료를 이 RPC로 해서 `/grade` 대신 여기 — §12 순서 7) ④ `today_quiz`는 옛 앱 호환으로 `article`(= `grammar.article`)도 계속 줌
- #28: `extract_v2`(effort medium, 씨앗 없음) → 저장 뒤 `_shared/quiz_items.ts`가 새 뜻을 모아 Haiku low 1회(`quiz_items_v1`)로 c·e 첫 문제 + **플래시카드 앞면 예문**(questions [F6] 추천안 ②)을 백그라운드로. `/confirm`·자동 저장·재저장 모두. 측정은 `llm_calls.latency_ms`(관리자 웹 /metrics/analysis · /costs 프롬프트 버전별)
- ja·zh: 읽기는 **기본형의 것**이라 활용형 빈칸(食べた)엔 가나 정답을 안 넣음(테스트로 잡은 버그). 병음 답은 성조 무시(xíng = xing2 = xing), ü는 v·u도 같게
- §12 순서 4·5: 설정은 `user_languages`·`profiles`로(`usePrefs`는 DB 값을 읽는 얇은 hook으로 바꿔서 다른 화면 수정 없음), 옛 기기 값은 온보딩 뒤 첫 실행 때 1회 업로드(DB가 기본값일 때만 덮어씀). **SwiftUI 컨트롤(`@expo/ui`, 이미 의존성)** — 출제량 `Slider`(step 5), 시간 `DatePicker`(시간만, 5분 단위로 맞춤), 학습 언어 `List`(편집 모드: ≡ 끌기 · − 빼기). 화면은 `components/NativeControls.tsx`만 써서 시뮬레이터에서 안 맞으면 그 파일만 바꿈. 햅틱(`expo-haptics`)은 새 네이티브 모듈이라 안 넣음. 알림 계획은 순수 함수(`lib/notify-plan.ts`) + 테스트 5개(무음 구간 자정 넘김, 64개 한도: 최대 44개)
- §12 순서 6·8: `define` 함수(5-4, Haiku low) + 앱에서 고칠 수 있게 · 공유 시트 1-3(문장 나누기 순수 함수 + 테스트 5개, 정규식 대신 글자 단위 스캔 — 3.5 같은 소수점에서 안 끊김)
- §13: 이벤트 `onboarding_step`·`sense_edited`·`setting_changed`(+ `level_changed`(수동)·`share_selection`), 검토 뜻 수정(연필 → 매칭 풀고 새 뜻, `candidates.edited`), admin view 19개(`20261213190000_admin_views.sql`), `apps/web`. 다시 시도 버튼(Should)은 `/analyze`가 사용자 JWT만 받아서 안 함
- 시뮬레이터에서 볼 것(이번 세션분): 설정 — 슬라이더 끌기·숫자·홈 문제 수 반영, 학습 언어 ≡ 끌기·− 빼기(편집 모드 모양), 레벨 시트 칩·자동 토글, 알림 시간 시트 시간 휠·추가·빼기, 받지 않을 시간 / 온보딩 0-2가 언어마다 / 5-4 직접 입력이 뜻을 채우는지 / 검토 연필 / 6-5 간격 / 공유 시트 1-3(여러 문장 Safari 공유) / 플래시카드 예문·읽기·팁 / 성 표기(das → 중성)

### 확인할 것 (답 없으면 추천안대로)
1. 0-2 언어별 레벨: **언어마다 한 화면**(추천) vs 한 화면에 언어 탭
2. 국기: 영어 🇺🇸 · 스페인어 🇪🇸 고정(추천) vs 사용자가 고르기
3. 최근 저장 **5개 + 전체 보기**(추천) vs 다른 개수
4. 슬라이더: **칸마다 끊어지며 + 햅틱**(추천, iOS 기본) vs 부드럽게 → 놓을 때 스냅
5. 직접 추가하는 알림 시간 **5개까지**(추천) vs 다른 개수
6. 라이트 모드의 hint·입력창 테두리도 대비 기준에 맞게 진하게(추천) vs Figma 색 그대로
7. 다크 모드에서 특히 안 읽힌 화면이 있으면 스크린샷 — F에 추가
8. ✅ 12/13 **1-3 텍스트 선택 단계는 MVP에 넣어 봄** (Figma #76) → 아래 I
9. ✅ 12/13 **'잘 모르겠어요'는 적응형 레벨로 구현** (문구 유지, 수치는 권장안대로) → 아래 I
10. ✅ 12/13 6-5에서 플래시카드 자가 평가 고치기는 **제외**
11. (Figma #6·#17) 아직 안 정해진 채 남은 제안 2건 — 검토할 표현이 남았는데 '학습 시작'을 누르면 "검토할 게 있어요" 안내(은석·현우 의견 갈림), 0-5 사용 가이드를 0-3 자동 저장 선택보다 앞에(현우) → 둘 다 지금대로(추천)

---

## 13. 관리자 웹 · 운영 지표 · LLM 비용 (12/13 4차 결정)

`docs/questions.md` 검토(12/13 아침)에서 정한 것. **관리자 웹은 MVP 이후가 아니라 지금 만든다(§1 순서 7).** 앱 사용자가 보는 기능이 아니라서 기능 동결 대상 밖이고, 발표 때 지표 화면으로 쓴다.

### 13.1 결정 요약

| 항목 | 결정 |
| --- | --- |
| 위치 | `apps/web` — Next.js(App Router) on **Vercel Hobby**(학교 프로젝트 = 비상업). Vercel에서 GitHub 레포 연결, Root Directory `apps/web`, PR마다 미리보기 주소 |
| 인증 | Supabase Auth **이메일 로그인(관리자 계정만)** + `app_metadata.role = 'admin'`(대시보드·SQL로 지정). 앱의 익명 로그인과 별개. 로그인 뒤 서버에서 role 확인, 아니면 403 |
| 데이터 읽기 | 서버 컴포넌트·Route Handler만 `SUPABASE_SECRET_KEY`로 읽음. **secret 키는 브라우저 번들 금지**(`NEXT_PUBLIC_` 금지). 집계 view는 `admin` 스키마 — API에 노출하되 권한은 `service_role`만 |
| 메뉴 (Must) | ① 지표 대시보드 ② 사용자 목록·사용자별 활동 ③ **캡처 원문·이미지·추출 결과 열람** ④ LLM 사용량·비용 |
| 메뉴 (Should) | ⑤ 실패 캡처 모아보기·다시 시도 ⑥ 프롬프트 버전별 추출 결과 비교 |
| 개인정보 | MVP 기간엔 원문 열람의 동의·범위 검토를 하지 않는다. **정식 서비스 전 D8·D9와 같이 재검토** |
| 시각화 | Next.js 페이지에 Recharts로 직접 (BI 도구 안 씀) |
| 비용 보기 | 학교 Anthropic Console을 바로 볼 수 없음 → **LLM 호출마다 토큰·비용을 우리 DB(`llm_calls`)에 기록**, USD·KRW로 표시 |
| 지출 안전장치 | **하루 예산 상한** — 오늘 합계가 상한을 넘으면 LLM을 부르지 않음. 캡차 없이 가는 대신(questions [Auth] 캡차), 확인할 수 없는 Console 월 한도를 대신함 |

### 13.2 운영 지표 (`admin` view)

| 묶음 | 지표 | 데이터 |
| --- | --- | --- |
| 성장·활성 | 일별 신규(익명) 가입, DAU·WAU·DAU/WAU, 가입일 묶음별 D1·D3·D7 잔존, 사용자당 앱 열기 수 | `profiles.created_at`, `events(app_opened)` |
| 온보딩 | 0-1~0-5 단계별 진행·이탈·뒤로가기, 건너뛰기 비율, 완료율 | **새 이벤트** `onboarding_step`, `profiles.onboarded_at` |
| 입력 (H1) | 캡처 수(경로·출처 앱·텍스트/이미지·언어별), 공유 퍼널(열기→전송, 300자 초과 뒤 이탈, 취소), 전송 뒤 앱을 연 비율, 글자 수 분포 | `captures`, `events(share_*, app_opened)` |
| 분석 품질·안정성 | 성공·실패율, 실패 코드별 건수, 분석 시간 p50·p95, `analyzing` 정체 건수, 다시 시도 횟수·성공률, 캡처당 후보 수·추천 비율·쉬운 단어 비율 | `captures(status, error, created_at, analyzed_at)`, `candidates`, `llm_calls` |
| 검토 (H2) | 검토 대기 건수·대기 시간, 확정률, 버린 후보 비율, **뜻 수정 비율**, 직접 입력·뜻 추가 비율, 자동 저장 켠 사용자 비율, 저장 뒤 9-4에서 뜻을 고친 비율 | `candidates(state, edited, origin)`, `captures.reviewed_at`, `profiles.auto_save`, `events(review_confirmed, sense_edited)` |
| 학습 (H4) | 퀴즈 시작→완료율, 중간 이탈, 유형별 정답률·풀이 시간, 채점 방식 비율(규칙·LLM·자가), LLM 채점 대기, FSRS 상태 분포, 밀린 복습 수, streak 분포, 재저장 비율 | `quiz_sessions`, `review_logs`, `quiz_items.type`, `cards`, `profiles.streak_days` |
| 알림 | 알림 탭으로 연 비율, 알림 끈 비율, 알림 시간 설정 분포·변경 | `events(app_opened{from:notification}, setting_changed)`, `profiles.notification_settings` |
| 콘텐츠 | 언어별 표현 수, CEFR·품사 분포, **사용자 레벨 대비 저장 단어 난이도**(쉬움·비슷·어려움), 고른 언어 vs 실제 저장 언어, 전체 사용자 인기 표현 Top N | `expressions`, `senses(cefr_level, pos)`, `user_languages`(§12-C) |
| 비용 | 일별·함수별·모델별·프롬프트 버전별 호출 수·토큰(입력·출력·캐시)·비용, 사용자당·캡처당·퀴즈 문제당 비용, 실패 호출 비용, 이번 달 누계·월말 예상, 오늘 지출 vs 하루 상한 | **새 테이블** `llm_calls`, `llm_prices`, `app_settings` |
| 사용자 상세 | 사용자별 타임라인(가입·캡처·검토·퀴즈·설정 변경), 캡처 원문·결과 | 위 테이블 전부 |

Edge Function 자체의 호출 수·에러·지연은 Supabase 대시보드(Functions·Logs)로 본다 — 별도 테이블 안 만듦.

### 13.3 새로 모으는 데이터 — 마이그레이션 v2에 합침 (§12-C)

```sql
-- LLM 호출 1번 = 1행. 앱(authenticated)은 못 읽고 못 씀(RLS 켜고 정책 없음), 함수(service_role)만 씀
create table public.llm_calls (
  id                 bigint generated always as identity primary key,
  created_at         timestamptz not null default now(),
  user_id            uuid references auth.users (id) on delete set null,   -- 사용자가 지워져도 비용 기록은 남김
  fn                 text not null check (fn in ('analyze','sense_match','grade','next_item','define','ask','other')),
  model              text not null,
  effort             text,
  prompt_version     text,
  capture_id         uuid,
  review_log_id      uuid,
  input_tokens       integer not null default 0,
  output_tokens      integer not null default 0,    -- 생각(thinking) 토큰 포함 — 응답 usage 그대로
  cache_read_tokens  integer not null default 0,
  cache_write_tokens integer not null default 0,
  latency_ms         integer,
  ok                 boolean not null,
  error_code         text,
  cost_usd           numeric(12,8) not null default 0  -- 호출 시점 가격으로 계산해 저장 (가격이 바뀌어도 기록 유지)
);
create index llm_calls_created_idx on public.llm_calls (created_at);
create index llm_calls_fn_created_idx on public.llm_calls (fn, created_at);
create index llm_calls_capture_idx on public.llm_calls (capture_id) where capture_id is not null;

-- 가격표 (USD / 100만 토큰). 프롬프트가 long_threshold 토큰을 넘으면 long_* 단가
create table public.llm_prices (
  model            text not null,
  effective_from   date not null,
  input            numeric not null,
  output           numeric not null,
  cache_read       numeric not null,
  cache_write      numeric not null,     -- 5분 캐시
  long_threshold   integer,
  long_input       numeric,
  long_output      numeric,
  long_cache_read  numeric,
  long_cache_write numeric,
  primary key (model, effective_from)
);
-- 시드: Haiku 5.5 (2026-10-07 출시 가격, 10만 토큰 이하 / 초과)
-- insert into llm_prices values ('claude-haiku-5-5','2026-10-07', 0.10,0.50,0.01,0.125, 100000, 0.50,2.50,0.05,0.625);

-- 관리자 웹에서 바꾸는 값
create table public.app_settings (
  key        text primary key,          -- 'usd_krw'(환율, 관리자가 입력), 'llm_daily_budget_usd'(하루 상한, 기본 1.0)
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- 결정: 앱이 cards·review_logs를 직접 못 쓰게 (FSRS는 서버만 계산)
revoke insert, update, delete on public.cards, public.review_logs from authenticated;
-- ⚠️ add_sense()는 지금 security invoker로 cards에 insert함 → v2에서 security definer + auth.uid() 소유 확인으로 바꿔야 위 revoke 뒤에도 동작

-- 집계 view 전용 스키마
create schema admin;   -- config.jsonc api.schemas에 'admin' 추가, usage·select는 service_role만
```

**새 이벤트 3개** (테이블 변경 없음, `events`에 그대로)
- `onboarding_step{step: '0-1'…'0-5', action: 'next'|'back'|'skip', lang?}` — 온보딩 퍼널
- `sense_edited{sense_id, where: 'review'|'detail'}` — 검토(F5) 또는 표현 상세(9-4)에서 뜻을 고침. 추출이 틀렸다는 신호(H2)
- `setting_changed{key, from, to}` — 자동 저장·출제량·쉬운 단어 가리기·알림 시간·레벨·학습 언어

**함수 쪽** — `_shared/llm.ts`(Anthropic 호출 한 곳)에서
- 호출 전: 오늘(Asia/Seoul) `sum(cost_usd)` ≥ `llm_daily_budget_usd`면 부르지 않음 → analyze는 `failed`·`llm_budget_exceeded`(검토 탭 문구 "잠시 뒤 다시 시도해 주세요"), grade는 규칙 채점 결과로(지금 LLM 실패 처리와 같음)
- 호출 뒤: 응답 `usage`로 토큰을 적고 `llm_prices`로 `cost_usd` 계산해 `llm_calls` insert. 실패한 호출도 기록(`ok=false`)

### 13.4 관리자 웹 구조

- 페이지: `/login` · `/`(오늘 요약 카드 + 7·30일 추이) · `/metrics/{growth,onboarding,capture,analysis,review,learning,notifications,content}` · `/users`, `/users/[id]` · `/captures`(상태·실패 코드·경로·언어·프롬프트 버전 필터), `/captures/[id]`(원문·이미지·`llm_output`·후보·확정 결과·관련 `llm_calls`) · `/costs`(일별·함수별·모델별·사용자당, USD·KRW, 월말 예상, 환율·하루 상한 설정)
- 이미지: Storage `captures` 버킷은 비공개 → 서버에서 signed URL(짧은 만료)
- 다시 시도(Should): 관리자 웹 서버가 `/analyze` retry를 secret 키로 호출
- view 이름 예: `admin.daily_captures`, `admin.analysis_quality`, `admin.share_funnel`, `admin.onboarding_funnel`, `admin.retention_cohort`, `admin.review_quality`, `admin.quiz_stats`, `admin.content_levels`, `admin.llm_cost_daily`
- env: `apps/web/.env.local`(로컬, 커밋 금지) + Vercel 프로젝트 Environment Variables — `NEXT_PUBLIC_SUPABASE_URL`·`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`(공개), `SUPABASE_SECRET_KEY`(서버 전용)
- CI: `web` 잡(타입체크·린트·`next build`) 추가. 배포는 Vercel GitHub 연동이 함

### 13.5 이번 검토에서 같이 정한 앱·서버 동작

| 항목 | 결정 |
| --- | --- |
| F5 검토에서 고치기 | **뜻 글자만 수정 가능**(행의 연필 아이콘). 고치면 `candidates.edited = true`, 기존 뜻 매칭은 풀리고 새 뜻으로. 표현 글자는 수정 안 함 → H2 '수정 없이 확정한 비율'이 잡힘 |
| 0-3 자동 저장 | Figma대로 **미리 선택**. H2 데이터는 팀원 2명이 테스트할 때 자동 저장을 직접 끄고 모음 |
| cards·review_logs 쓰기 | v2에서 `authenticated` 권한 회수 (위 SQL) |
| 정식 로그인 | MVP는 익명만. **팀 규칙: 발표 끝날 때까지 앱을 지우지 않기**(지우면 데이터 복구 불가). 7일 재설치는 Xcode로 덮어 설치 |
| 학습 언어·레벨 | §12-C `user_languages`로 DB 저장 (기기 저장안 폐기) — 레벨 대비 난이도 분석(13.2 콘텐츠)에 씀 |
| 캡차 | 넣지 않음. 하루 예산 상한(13.3)으로 비용 남용을 막음 |
| 문구 | 0-2 확정 문구 유지 · 0-3·0-4 한 줄 + 회색 서브텍스트 · 8-1 "○○, 기억나시나요? 지금 복습하러 가기" · 8-2 "연속 N일째! 오늘 안에 복습을 마무리해주세요" |

### 13.6 순서 · 끝났다는 기준

| 순서 | 작업 | 끝났다는 기준 |
| --- | --- | --- |
| 1 ✅ 코드 | 마이그레이션 v2에 13.3 합침 (§12 순서 3과 함께) `(high)` | 로컬 DB 테스트: 앱 토큰으로 `llm_calls` 조회·`cards` insert 거절, `add_sense` 동작, `admin` view는 service_role만 |
| 2 ✅ 코드 | `_shared/llm.ts` 기록 + 하루 예산 상한 | 클라우드 스모크 뒤 `llm_calls` 행·`cost_usd > 0`, 상한을 0으로 두면 `llm_budget_exceeded` |
| 3 ✅ 코드 | 앱: 이벤트 3개, 검토 뜻 수정 | 시뮬레이터에서 해당 동작 뒤 `events`·`candidates.edited` 확인 |
| 4 ✅ 코드 · ⏳ Vercel | `apps/web` 뼈대 + Vercel 연결 + 관리자 로그인 | 미리보기 주소에서 관리자 로그인, 일반 계정은 403 |
| 5 ✅ 코드 · ⏳ 클라우드 | admin view + 대시보드·비용·캡처 열람·사용자 목록 | 클라우드 데이터로 숫자가 SQL 직접 조회와 같음 |
| 6 | 실패 캡처 다시 시도·프롬프트 버전 비교 (Should, 시간 남으면) | — |

---

## 14. 분석 출력 형식 · 언어별 특성 · FK 단순화 (12/13 5차 결정)

처음 제안됐던 LLM 출력 JSON(문맥 분리·`reading`·`language_meta`·`tip_ko`)을 지금 스키마·`extract_v1`과 대조해서 정한 것. **DB는 마이그레이션 v3 한 번**(v2와 같이 클라우드 적용), 프롬프트는 `extract_v2`. 클라우드 데이터는 테스트용이라 지워도 됨(12/13 현우).

### 14.1 결정 요약

| 항목 | 결정 |
| --- | --- |
| 문맥 문장 | 후보마다 `context_sentence`를 복사하던 것 → 출력 최상위 `contexts[]`(`id`·`text`·`translation`·`is_truncated`), 후보는 `context_id`로 가리킴. 한 문장에서 후보 여러 개가 보통이라 |
| 문맥 번역 | **추가.** 저장 시 `contexts.translation` → 검토 화면, 퀴즈에서 어느 뜻을 묻는지 힌트(D2) |
| `is_truncated` | **추가.** 스크린샷 등에서 잘린 문장. true면 저장 문맥 빈칸(b)·작문(d) 문제를 만들지 않음 |
| `kind` | **추가.** `word`·`phrase`·`idiom` (`expressions.kind`, `candidates.kind`). 퀴즈 유형 고를 때 참고 |
| 난이도·문법 정보 위치 | **뜻 단위로.** `cefr`·`grammar`·`reading`·`tip`은 `senses` 안 — papel 종이 A1 / 역할 B1, el capital(자본) / la capital(수도)처럼 뜻마다 다름 |
| `article` → `grammar` jsonb | 언어별 키: 성이 있는 언어 `gender`(`m`·`f`·`n`)·`article`·`plural`, ja `verb_class`, zh `measure_word`. CHECK 없이 schema.md에 언어별 키 목록. 앱의 성 표기는 `grammar.gender`만 읽음 → `questions.md` [F5] 성 표기 버그(das가 (남))도 같이 해결 |
| `reading` | **뜻 단위** — 行 xíng(가다) / háng(줄·업종), 上手 じょうず / うわて. ja는 히라가나, zh는 성조 부호 병음, 그 밖 언어는 null |
| `tip` | 뜻 단위. 쉬운 단어거나 필요 없으면 null |
| `surface_number` | 넣지 않음 — 뜻이 아니라 문장 속 형태 정보이고 쓰는 곳 없음 |
| `matched_sense_id`·`in_context`·문제 씨앗(`cloze`·`compose`) | `matched_sense_id`·`in_context`는 **그대로 유지**(재저장 D1·F7에 필요). `contextual_sense_ref`·`recommended_sense_ref`는 넣지 않고 `in_context` 하나 (확인할 것 1). **문제 씨앗 `cloze`·`compose`는 12/13 16시 #28 결정으로 출력에서 뺌** — 저장 뒤 백그라운드 생성(§12-G #28) |
| `recommended`·`is_easy` | 그대로 (후보 단위) |
| `_ko` 붙은 이름 | 안 씀. `meaning`·`translation`·`tip`은 `profiles.native_lang`으로 출력 (지금 프롬프트와 같음) |
| 레벨 체계 | ja·zh도 **CEFR 하나** (JLPT·HSK 안 씀) — `user_languages.level`·적응형 레벨(§12-I)과 그대로 비교 |

### 14.2 출력 형식 (`extract_v2`)

```jsonc
{
  "language": "es",
  "contexts": [
    { "id": "c1", "text": "Ella jugó un papel importante en el proyecto.",
      "translation": "그녀는 그 프로젝트에서 중요한 역할을 했다.", "is_truncated": false }
  ],
  "candidates": [
    {
      "context_id": "c1",
      "expression": "papel",            // 문장 속 형태
      "base_form": null,                // 기본형 (같으면 null) — 지금과 같음
      "kind": "word",
      "pos": "noun",
      "recommended": true,
      "is_easy": false,
      "senses": [
        { "meaning": "역할", "reading": null, "cefr": "B1",
          "grammar": { "gender": "m", "article": "el" },
          "tip": "jugar un papel = 역할을 하다",
          "in_context": true, "matched_sense_id": null },   // cloze·compose 씨앗은 #28로 뺌 — 저장 뒤 생성
        { "meaning": "종이", "reading": null, "cefr": "A1",
          "grammar": { "gender": "m", "article": "el" },
          "tip": null, "in_context": false, "matched_sense_id": "<기존 sense id>" }
      ]
    }
  ]
}
```
- zh 예: 行 하나에 `{ "meaning": "가다", "reading": "xíng" }`·`{ "meaning": "줄, 업종", "reading": "háng" }` 두 뜻
- 출력 검사(코드)에 추가: `context_id`가 `contexts`에 있는지, ja·zh 뜻은 `reading`이 비어 있지 않은지

### 14.3 일본어·중국어 처리

- **뜻 매칭 1단계 n-gram**: 지금 `ngrams()`(`_shared/text.ts`)는 공백·문장 부호로 단어를 나눠서, 띄어쓰기 없는 ja·zh는 문장 전체가 한 덩어리 → 기존 뜻을 못 찾음. ja·zh는 **글자 단위 1~4자** n-gram(개수 상한 400 유지). 활용형(食べた → 食べる)은 지금처럼 추출 뒤 `norm_key` 2차 매칭(low)
- **정규화 NFC → NFKC**: 전각·반각(Ｗ/W, ｶ/カ)을 같게. 악센트는 NFKC에서도 남아서 D3(papa ≠ papá) 그대로. DB `normalize_expression`과 TS `normalizeExpression`을 같이 바꾸고, generated 칸 `norm_key`는 v3에서 다시 계산(함수만 바꾸면 저장된 값이 안 바뀜)
- **채점 (12/13 결정)**
  - ja: **가나로만 쓴 답도 정답.** `accepted_answers`에 그 뜻의 `reading`을 같이 넣고, 비교 전에 가타카나 → 히라가나. 맞으면 원래 표기(漢字)를 같이 보여줌
  - zh: **병음 답도 받음.** 기본값: 성조는 무시하고 정답 + 올바른 성조 표시(스페인어 악센트 규칙 D3과 같게) → `xíng`·`xing2`·`xing` 모두 정답. 숫자 성조는 비교 전에 지움 (확인할 것 2). 한자 답은 그대로 비교, 간체·번체 변환은 MVP 밖
  - ⚠️ **지금 `looseKey()` 버그 (ja)**: NFD 뒤 결합 문자(`\p{M}`)를 지우는데, 일본어 탁점·반탁점(U+3099·U+309A)도 결합 문자라 같이 지워짐 → が = か, ぱ = は로 채점됨. 결합 문자 제거는 라틴 문자 악센트에만 적용하고 ja 테스트 추가
- **표시**: 저장 목록·표현 상세·퀴즈에서 `reading`을 표현 옆에 회색 한 줄(후리가나 ruby는 MVP 밖)
- 300자 한도는 언어 상관없이 같게 둠 (ja·zh는 같은 글자 수에 내용이 더 많지만 그대로)

### 14.4 FK 단순화 (12/13 결정: 단순화)

- **왜:** v1은 하위 테이블이 부모를 `(id, user_id)` 복합 FK로 참조(contexts는 `(sense_id, expression_id, user_id)` 세 칸) → FK 대상용 unique 제약이 늘고(senses·cards 각 2개), 관계가 복잡해 보이고, `expressions → contexts` 직접 FK가 없어서 PostgREST 임베드가 400(§12 #4)이었음. 다른 사용자 데이터 보호는 RLS가 이미 하고 있고, 복합 FK의 실제 효과는 service_role 코드 실수로 사용자가 섞인 행을 DB가 막는 것 → 아래 쓰기 규칙과 테스트로 대신함
- **FK는 한 칸으로**: `candidates.capture_id`, `senses.expression_id`, `contexts.sense_id`·`capture_id`, `cards.sense_id`, `quiz_items.sense_id`·`context_id`, `review_logs.card_id`·`quiz_item_id`·`session_id`. cascade·set null 동작은 그대로. FK 대상용 `unique (id, user_id)`·`unique (id, expression_id, user_id)` 삭제
- **`contexts.expression_id` 삭제** — 뜻을 거쳐 찾음(같은 정보가 두 군데 있으면 어긋날 수만 있음). 'N번 저장함'은 이미 senses 아래 contexts로 셈(#23 ①)
- **`user_id`는 모든 테이블에 유지** → RLS 한 줄 정책(schema.md §5) 그대로
- **쓰기 규칙: 읽기는 RLS, 쓰기는 service_role(Edge Function)·security definer RPC**
  - v2의 `cards`·`review_logs` 회수에 더해 `senses`·`contexts`·`quiz_items`·`candidates` insert도 authenticated에서 회수
  - 앱이 지금 직접 쓰는 곳(12/13 코드 확인) → 칸 단위 grant만 남김: `expressions(deleted_at)`, `senses(meaning)`, `captures(reviewed_at, dismissed_at)`, `profiles`, `events` insert, `quiz_sessions` insert
  - 9-4 예문 추가(`lib/library.ts`의 `contexts` insert)는 RPC로 옮김 — `add_sense`에 예문 인자를 붙이거나 `add_context(sense_id, sentence)`
  - RPC는 `user_id`를 인자로 받지 않고 부모 행(capture·expression·sense)에서 꺼내 씀. 앱이 부르는 RPC는 부모 소유자 = `auth.uid()` 확인
- **DB 테스트**: 남의 sense_id로 RPC 거절, 앱 토큰으로 insert·허용 칸 밖 update 거절, `expressions?select=…,senses(…,contexts(…))` 임베드 동작, cascade·set null 그대로

### 14.5 마이그레이션 v3 (`2026121318xxxx_v3_lang_fk.sql`)

v2(`20261213160000`)는 코드·로컬 테스트가 끝났고 클라우드 적용 전 → **v2는 건드리지 않고 v3를 따로** 만들어 클라우드에 v2·v3를 한 번에 올림.
- `senses`: `article` → `grammar jsonb not null default '{}'`(기존 값은 `{"article": …}`로 옮김), `reading text`, `tip text` 추가
- `contexts`: `translation text`, `is_truncated boolean not null default false` 추가, `expression_id` 삭제
- `expressions`·`candidates`: `kind text check (kind in ('word','phrase','idiom'))` 추가
- `candidates`: `context_translation`·`context_truncated` 추가, `article`·`cefr_level` 삭제(`senses` jsonb 안으로), `senses` jsonb 모양은 14.2
- 14.4 FK·unique·권한 변경, RPC(`apply_confirm`·`add_sense`·`today_quiz` 등) 고침
- `normalize_expression` NFKC + `norm_key` 다시 계산
- **클라우드 데이터**: 적용 전에 학습 데이터만 1회 SQL로 비움 (마이그레이션 파일에는 안 넣음) — `captures`(→ candidates)·`expressions`(→ senses·contexts·cards·quiz_items)·`quiz_sessions`·`review_logs`, profiles의 streak 값. **남김**: `auth.users`·`profiles`·`user_languages`·`capture_tokens`(팀원 기기 익명 계정과 공유 확장 토큰 유지)·`events`·`llm_calls`. 그래서 옛 모양 `candidates.senses`를 읽는 코드는 만들지 않음, v2 백필(#23 ② 등)도 클라우드에선 해당 행 없음
- 적용 뒤: `schema.md`에 §8(v3) 추가 + §2 표·§6 구현 메모 갱신, 함수 재배포(`analyze`·`confirm`·`grade`)

### 14.6 코드 영향

| 곳 | 바꿀 것 |
| --- | --- |
| `_shared/prompts/extract_v2.ts` (새로) | 14.2 형식, ja·zh `reading` 규칙, 출력 검사. `prompt_version` 올림 |
| `_shared/text.ts` | NFKC, ja·zh 글자 n-gram, `looseKey` ja 탁점, 가나·병음 채점 키 |
| `_shared/analyze.ts`·`confirm.ts`·`grade.ts`, `functions/confirm` | 문맥 목록 → 후보, `grammar`·`reading`·`tip`·`kind`·`translation` 저장, `expression_id` 없는 contexts, `accepted_answers`에 reading |
| 앱 `lib/review.ts`·`library.ts`·`quiz.ts`, `capture/[id].tsx`, `expression/[id]/*`, `quiz.tsx` | select에서 `expression_id`·`article` 빼고 `grammar`·`reading`·`tip`·`translation`, 성 표기는 `grammar.gender`(표 하나로), 9-4 예문 추가는 RPC |
| 테스트 | DB `tests/db/v3.sql`, deno `text`·`analyze`·`confirm`·`grade`, `smoke-capture.sh`(앱 select 단계 그대로 통과) |

### 14.7 순서 · 끝났다는 기준

§1 순서 6 안에서 **§12 순서 3의 클라우드 적용 전에** 한다(v2·v3를 한 번에 올리려고).

| 순서 | 작업 | 끝났다는 기준 |
| --- | --- | --- |
| 1 ✅ | 마이그레이션 v3 + DB 테스트 `(high)` | v1·v2·v3 테스트 전부 통과, 14.4 DB 테스트 통과 |
| 2 ✅ | `text.ts` (NFKC·n-gram·`looseKey`·가나·병음) | deno 테스트: が≠か, たべる = 食べる(reading), xing2 = xíng, 中文 문장에서 n-gram으로 기존 표현 찾음 |
| 3 ✅ 코드 | `extract_v2`(씨앗 없이, effort **medium** — #28)·`analyze`·`confirm`(저장 뒤 첫 AI 문제 백그라운드 생성, `quiz_items_v1` — #28)·`grade` | deno 테스트 통과, 로컬에서 es·ja·zh 문장 하나씩 분석 → 검토 → 저장 |
| 4 ✅ 코드 | 앱 select·표시 | 타입·린트 통과, 시뮬레이터에서 성 표기·읽기·tip·문맥 번역이 보임 |
| 5 ✅ DB · ⏳ 함수·스모크 | 클라우드: 학습 데이터 비우기 → v2·v3 적용 → 함수 재배포 → 스모크 | `SMOKE_EXPECT_LLM=1` 스모크 PASS, 스키마 지문이 로컬과 같음 |
| 6 | ja·zh 평가 문장 몇 개 (`eval-hard-words.sh`에 추가) | 읽기·뜻 매칭·채점(가나·병음) 결과를 `questions.md` [analyze] 품질에 기록 · #28: high·medium 분석 시간·품질 비교(`llm_calls.latency_ms`), 문장 하나 5초 이하 목표 |

### 14.8 확인할 것 (답 없으면 기본값대로)
1. 원문에서 쓰인 뜻과 기본 체크할 뜻이 다른 경우가 있나? — 기본값: 없음, `in_context` 하나로 둘 다 처리
2. 병음 성조 — 기본값: **무시하고 정답 + 올바른 성조 표시**. 성조까지 맞아야 정답으로 하려면 알려 주기
3. 클라우드 학습 데이터 비우는 범위 — 기본값: 14.5대로 (`events`·`llm_calls`는 남김)
