# MVP 개발·배포 계획 (가칭 PQRST / jupjup)

- 마감: **2026-12-19 (토)** · 마지막 정리: 12/13 저녁
- 이 파일이 계획의 정본. 데이터 구조는 `docs/schema.md`, 사람이 정할 것은 `docs/questions.md`
- 노션 명세(데이터·기능·디자인)는 `docs/notion/`에서 만들어 올림. 내용이 다르면 이 레포 문서가 맞음

### 판단 원칙
1. 애매하면 뺀다 — 공유 → 저장 → 복습이 돌아가면 나머지는 제외
2. 디자인은 최소로 — 기본 컴포넌트와 OS 기본 동작
3. "예쁜가"보다 "동작하는가, 헷갈리지 않는가"
4. 화면·문구는 가볍게, **DB 구조와 데이터 수집만 신중하게**

---

## 0. 지금 상태 (12/13 저녁)

코드는 Must 범위 전부와 관리자 웹까지 들어가 있음. **남은 건 확인·배포·QA.** 작업 브랜치는 `feat/feedback-3` (로컬 커밋, 푸시 전).

| 영역 | 상태 |
| --- | --- |
| DB | 마이그레이션 6개(v1 · RPC v1 · v2 · v3 · admin view · 트리거 권한 회수). 로컬 DB 테스트 162개 통과. **클라우드 적용 완료**, 스키마 지문이 로컬과 같음 |
| Edge Functions | `capture`·`analyze`·`confirm`·`grade`·`define`. deno 테스트 64개 통과. **클라우드는 옛 함수 → 재배포 필요** |
| 앱 (Expo SDK 58) | F0·F1·F2·F5~F9 + 앱 안 추가 + 3차 피드백 29건. `tsc`·lint·`npm test` 19개·iOS JS 번들 통과. **시뮬레이터 확인 전** |
| 관리자 웹 (`apps/web`) | Next.js 16, 로그인·지표 8묶음·사용자·캡처 열람·LLM 비용. build 통과. **Vercel 연결 전** |
| 안 함 (Should) | F3 JSON 가져오기, F4 즉석 질문, Android 분석 완료 푸시, 관리자 실패 캡처 다시 시도 |

### 바로 할 일 (순서대로)
- [ ] **함수 재배포** — 지금 클라우드는 새 DB + 옛 함수라 분석·저장이 실패함. Mac에서 `supabase functions deploy --project-ref ckddkgjnajlcccfidyok --use-api` → `SMOKE_EXPECT_LLM=1 ./supabase/scripts/smoke-capture.sh`
- [ ] 앱 다시 빌드 (`npx expo run:ios`) — `@expo/ui` SwiftUI 컨트롤이 새로 들어가서 네이티브 빌드 필요
- [ ] 시뮬레이터 한 바퀴 — 온보딩 → 공유(Safari·사진) → 검토 저장 → 퀴즈 → 결과 → 알림 예약 (`apps/mobile/README.md`)
- [ ] 시뮬레이터에서 볼 화면: 설정(슬라이더·언어 순서·레벨 시트·알림 시간 휠), 0-2 언어별, 5-4 뜻 자동 채움, 검토 연필, 6-5 간격, 공유 시트 1-3, 플래시카드 예문·읽기, 토스트 위치, 홈 끝 스크롤, 라이트·다크
- [ ] 클라우드 대시보드 → Data API → Exposed schemas에 `admin` 추가
- [ ] Vercel 프로젝트(Root `apps/web`) + env 3개, 관리자 계정에 `app_metadata.role = 'admin'` (`apps/web/README.md`)
- [ ] GitHub 변수 `SUPABASE_PROJECT_REF`·`SUPABASE_PUBLISHABLE_KEY`, 비밀 `SUPABASE_ACCESS_TOKEN`·`SUPABASE_DB_PASSWORD` → CI 첫 실행 통과
- [ ] 추출 품질(H2) — 팀원 평가 문장 30개 + ja·zh 몇 개. effort medium으로 품질이 떨어지면 high로 되돌림. 목표: 문장 하나 5초 이하(`llm_calls.latency_ms`)
- [ ] 실기기 설치 — App Group이 무료 Personal Team 서명에서 되는지. 안 되면 capture token 공유 방식 변경
- [ ] 팀 공지: 발표 끝날 때까지 앱 삭제 금지 (익명 계정이라 지우면 데이터 복구 불가)
- [ ] `questions.md` 열린 항목 답 (없으면 적힌 기본값대로)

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
| 6 | 3차 피드백 (§8) + 분석 출력·언어별 처리 (§9) | ✅ 코드 · ✅ 클라우드 DB · ⏳ 함수 재배포 |
| 7 | 관리자 웹 (§7) | ✅ 코드 · ⏳ Vercel |
| 8 | **기능 동결** → 시뮬레이터·실기기 QA, 버그 수정 | 지금 여기 |
| 9 | 마무리, 발표 준비, 제출 | |

- 관리자 웹은 앱 사용자 기능이 아니라 기능 동결 대상 밖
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
| Should | F4 즉석 질문, F3 JSON 가져오기, Android 분석 완료 푸시 | 안 함 |
| MVP 이후 | 사용자용 웹 | Next.js on Vercel, 화면만 |
| 제외 | 오늘의 추천 탭, 홈 위젯, Voice to text, 새 콘텐츠 추천, MCP 연동, 햄버거 메뉴, 6-5 플래시카드 평가 고치기 | |

F 번호는 Notion User Flow 묶음 순서라 사용 순서와 다르지만 Figma·브랜치·코드가 모두 이 번호를 써서 그대로 둠. 사용 순서: F0 → F1·F2·앱 안 추가 → F5 → F7 → F6 → F8 → F9.

지원 언어: 영어·스페인어·일본어·중국어. 모국어(뜻 풀이)는 한국어.

---

## 3. 아키텍처

```
[다른 앱] ─공유→ [iOS Share Extension]
                     │ POST /capture  (capture token)
[앱 안 사진·텍스트] ─┘ POST /capture  (로그인 세션)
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
           [Postgres + RLS] ← 앱(Expo Router, supabase-js)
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

### 백엔드 위치 (12/13 결정)
| 부분 | 위치 | 이유 |
| --- | --- | --- |
| 사용자 요청 함수 | Supabase Edge Functions | 짧은 요청 + LLM 대기라 무료 한계(CPU 2초·150초)에 안 닿음. DB·Auth·Storage와 한곳 |
| 앱 | Expo (React Native) | 공유 확장·로컬 알림이 네이티브 |
| 관리자 웹 · 이후 사용자 웹 | Next.js on Vercel, 화면만 | 같은 API·DB view를 읽음. 백엔드를 나누지 않음 |
| 무거운 미디어 처리 (하게 되면) | 별도 서버 또는 외부 API | 무료 함수 한계를 넘음 |

옮기기 쉽게: 비즈니스 로직은 `_shared/` 순수 함수, Supabase에 묶인 코드는 각 함수 `index.ts`·`deps.ts`에만, 집계는 DB view·RPC로.

---

## 4. 역할

| 사람 | 역할 |
| --- | --- |
| 정현우 (Mac) | 구현 대부분 (Claude Code). PR 셀프 머지 전 팀원 한 명이 훑어보기 |
| Mac 팀원 | 시뮬레이터 QA, 화면·문구 검토, 실기기 확인 |
| Windows 팀원 | 추출 평가 세트(H2) 30문장 + 기대 결과, Supabase 대시보드로 데이터 확인 |

---

## 5. 레포·배포

```
PQRST/
├─ apps/mobile/   # Expo Router 앱 + 공유 확장 타깃(targets/share)
├─ apps/web/      # Next.js 관리자 웹 — Vercel
├─ supabase/      # config.jsonc, migrations, functions, tests/db, scripts
├─ docs/          # plan.md, schema.md, questions.md, design/, notion/
└─ .github/workflows/ci.yml
```
- PR 기반, `main` 직접 수정 금지. 브랜치 `feat/…`·`fix/…`
- env는 배포 대상별: `supabase/functions/.env`(로컬 비밀값) · `apps/mobile/.env`(`EXPO_PUBLIC_*`만) · `apps/web/.env.local` + Vercel. 비밀값과 공개값을 섞지 않음
- CI: functions · supabase(로컬 스택에서 DB 테스트 + 스모크) · app · web · deploy(`main` → `db push` + `functions deploy`)
- Supabase CLI 3.x는 설정 파일이 `supabase/config.jsonc`. 모든 함수 `verify_jwt=false`, 호출자는 코드에서 확인

### iPhone 우선 (유료 Apple 계정 없음)
- 개발은 iOS 시뮬레이터(`npx expo run:ios`). Expo Go는 공유 확장이 안 돼서 안 씀
- 시뮬레이터로 안 되는 것: 공유 확장 메모리 한도·속도, 실제 앱(인스타·유튜브)에서 공유 → 실기기에서 한 번 확인
- 무료 Personal Team: 번들 ID·App Group에 `APP_VARIANT` 접미사(`com.pqrst.app.<이름>`), 7일마다 재설치, 원격 푸시 불가(분석 완료는 홈 탭 배지)
- 외부 사람 iPhone엔 설치 불가 → H1~H4 검증은 팀원 iPhone 2대 기록 중심. 필요하면 Android APK·웹 버전 검토

---

## 6. 가설 지표

| 가설 | 지표 | 이벤트·데이터 |
| --- | --- | --- |
| H1 공유가 편한가 | 공유 → 전송 완료율, 1-3 취소율·고른 문장 수, 300자 초과 뒤 이탈, 전송 뒤 앱 연 비율 | `share_opened`·`share_selection`·`share_over_limit`·`share_sent`·`share_cancelled`·`app_opened` |
| H2 추출이 맞는가 | 수정 없이 확정한 비율, 뜻 수정·직접 입력·뜻 추가 비율 | `review_confirmed`, `sense_edited`, `candidates.edited·origin` |
| H3 LLM 연동 | 사용자당 JSON 가져오기 수 | `llm_import` (F3 안 해서 없음) |
| H4 복습이 이어지나 | D1·D3·D7 퀴즈 완료율, 재저장 비율 | `quiz_completed`, `resave_detected`, `review_logs` |

보는 곳: 관리자 웹(§7). 그 전엔 Supabase 대시보드.

---

## 7. 관리자 웹 · 운영 지표 · LLM 비용

| 항목 | 결정 |
| --- | --- |
| 위치 | `apps/web`, Vercel Hobby (학교 프로젝트 = 비상업) |
| 인증 | Supabase 이메일 로그인 + `app_metadata.role = 'admin'`, 아니면 403 |
| 데이터 | 서버에서만 secret 키로 `admin` 스키마 view 19개를 읽음. secret 키는 브라우저 번들 금지 |
| 페이지 | `/` 오늘 요약 · `/metrics/{growth,onboarding,capture,analysis,review,learning,notifications,content}` · `/users` · `/captures` · `/costs` |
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
- **12/13 추가 — 설정 학습 언어 시트**: 고른 언어(편집 모드 − ≡)와 안 고른 언어(+ 행)의 모양이 너무 달라서 온보딩 0-1과 같은 체크 목록으로 통일. 고른 언어 행 오른쪽 ≡를 잡고 위아래로만 끌어 순서 바꿈(`DragList.tsx`, SwiftUI `ReorderList` 제거). tsc·lint·test 통과, 시뮬레이터 확인 전
- **분석 속도**: 첫 AI 문제를 analyze에서 빼서 저장 뒤 백그라운드로, analyze effort high → medium. Vercel로 옮겨도 시간은 거의 안 줄어서(대부분 Haiku 생성) 안 옮김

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
| 클라우드 함수가 옛 버전 | 재배포 + 스모크가 1순위 (§0) |
| iOS 외부 배포 불가 | 팀원 iPhone 기록으로 검증, 필요하면 Android APK·웹 |
| 시뮬레이터와 실기기 차이(확장 메모리) | 실기기 확인, 이미지는 업로드 전 축소(긴 변 1600px) |
| 뜻 매칭 오판 | "애매하면 새 뜻". 잘못 쪼갠 건 나중에 합칠 수 있음 |
| effort medium으로 추출 품질 하락 | 평가 세트로 비교, 떨어지면 high (상수 한 줄) |
| Edge Function 한계 | 지금은 LLM 대기 위주라 여유. 546·CPU 초과가 보이면 그 함수만 분리 |
| 무료 Supabase 프로젝트 일시정지 | 테스트 공백 뒤·발표 전 대시보드 확인 |
| 로컬에선 백그라운드 분석이 끝까지 안 돎 | `analyzing`에 멈추면 클라우드에서 확인 |
| 학교 Console이라 비용·한도를 못 봄 | `llm_calls` 기록 + 하루 상한 |
| 관리자 웹 secret 키 노출 | 서버 전용, `NEXT_PUBLIC_` 금지, CI가 번들 검사 |
| 익명 계정이라 앱 삭제 시 데이터 손실 | 발표 끝까지 삭제 금지, 재설치는 Xcode 덮어 설치 |

---

## 부록. 지나간 결정 (요약)

코드 주석의 옛 절 번호: 옛 §12(3차 피드백) → 지금 §8, 옛 §13(관리자 웹) → §7, 옛 §14(분석 출력) → §9. 옛 상세(원인 분석·SQL 초안)는 12/13 저녁 정리 전 커밋의 `docs/plan.md`에 있음.

- 12/12 2차 피드백: 2-4 '문질러 선택' 삭제, 7-4 삭제 → 7-2 하나, 채점 2단계, 상태 라벨 삭제, 9-4 뜻 추가, 온보딩 건너뛰기 허용. 확정 문구 — 0-2 "앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요.", 8-1 "○○, 기억나시나요? 지금 복습하러 가기", 8-2 "연속 N일째! 오늘 안에 복습을 마무리해주세요"
- 12/13 오전: 스키마 D1~D10 확정, 백엔드 위치 결정, 관리자 웹을 MVP 기간에 만들기로, 캡차 대신 하루 LLM 예산 상한, 정식 로그인 없음(익명만)
- 12/13 오후: 와이어프레임 v3 기준으로 화면 다시 짬(탭 3개: 홈·저장 목록·설정, 검토는 홈 버튼으로), API 키 401 문제 해결(새 키)
- 계획과 달라진 구현: FSRS는 앱이 아니라 서버, `feedback` 함수 없이 `grade`가 작문 피드백 같이, RPC 이름 `apply_confirm`·`apply_review`, 공유 확장은 `expo-targets` 2.6(SDK 58 그대로), capture token은 App Group UserDefaults
