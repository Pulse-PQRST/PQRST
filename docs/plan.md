# MVP 계획 (가칭 PQRST)

- 마감: **2026-12-19 (토)**
- 이 파일이 계획의 정본. 데이터 구조는 `docs/schema.md`, 사람이 정할 것은 `docs/questions.md`·`docs/questions/`

### 판단 원칙
1. 애매하면 뺀다 — 공유 → 저장 → 복습이 돌아가면 나머지는 제외
2. 디자인은 최소로 — 꾸미지 않은 심플한 기본 컴포넌트와 OS 기본 동작 (직접 만든 납작한 컨트롤도 됨)
3. "예쁜가"보다 "동작하는가, 헷갈리지 않는가"
4. 화면·문구는 가볍게, **DB 구조와 데이터 수집만 신중하게**

---

## 0. 지금 상태 (12/17)

**기능 동결 → QA 단계.** Must 범위 코드는 전부 들어갔고 시뮬레이터·실기기(iPhone 16 Pro)에서 주요 흐름을 확인함.

| 영역 | 상태 |
| --- | --- |
| DB | 마이그레이션 9개 (`schema.md` 표, 12/17 v4 추가 — 클라우드 미반영). 클라우드는 v3 + admin view까지 적용. `evaluate_level_no_temp`·`admin_views_v2`는 `supabase db push` 확인 필요 |
| Edge Functions | `capture`·`analyze`·`confirm`·`grade`·`define` 클라우드 배포(12/14). 12/17 `sense-items` 추가·analyze(extract_v3·재인식)·grade(zh 한자)·capture(JWT share_*) 변경 — 클라우드 미반영 |
| 앱 (Expo SDK 58) | F0·F1·F2·F5~F9 + 앱 안 추가. 시뮬레이터·실기기 확인, 실기기 QA 수정(`fix/device-qa`) 머지 |
| 관리자 웹 | 별도 개인 레포 `HYE0NU/PQRST_admin` (Next.js 16, 개인 Vercel Hobby) |
| 사용자 웹 | 12/15 배포 중단. 임시 버전은 `HYE0NU/PQRST_web_legacy`(보관)에만 |
| 안 함 (Should) | F3 JSON 가져오기, F4 즉석 질문, Android 분석 완료 푸시, 관리자 '다시 분석' |

### 남은 일
- [ ] **4차 피드백(`feat/feedback-round4`) 클라우드 반영** — `supabase db push`(v4) · `supabase functions deploy`(sense-items 포함) · 대시보드 이메일 템플릿 'Magic Link'·'Change Email Address'에 `{{ .Token }}`(내용은 `supabase/templates/`) · 앱 다시 빌드(expo-haptics, Android share-intent)
- [ ] 4차 피드백 손으로 확인: 시뮬레이터 탭 흐름(온보딩·설정 알림·편집·영역 다시 지정·추가 학습), Android 실기기 공유·텍스트 선택 메뉴
- [ ] 클라우드 DB에 `supabase db push` (마이그레이션 7·8번) — 사람이 실행
- [ ] 실기기 남은 확인: 알림 실제 도착, 스크린샷 핀치 확대, 큰 글자에서 공유 시트, 공유 확장 메모리(큰 사진), 알림 시간 휠로 시간 바꾸기
- [ ] 시뮬레이터에서 더 볼 화면: 0-2 언어별, 5-4 뜻 자동 채움, 검토 연필, 6-5 간격, 공유 시트 1-3, 플래시카드 예문·읽기, 라이트·다크
- [ ] GitHub 변수 `SUPABASE_PROJECT_REF`·`SUPABASE_PUBLISHABLE_KEY`, 비밀 `SUPABASE_ACCESS_TOKEN`·`SUPABASE_DB_PASSWORD` → CI deploy 잡 첫 실행
- [ ] 추출 품질(H2) — 12/14 결정: 지금 구현으로 두고 프롬프트 개선은 팀원 담당. 평가 문장 30개 + ja·zh 몇 개 + `questions.md`의 품질 문제와 같이. 목표: 문장 하나 5초 이하(`llm_calls.latency_ms`)
- [ ] Android APK — 버그 정리·iOS 확인이 끝난 뒤 (§9)
- [ ] `questions.md`·`questions/*.md` 열린 항목 답 (없으면 적힌 기본값대로)
- [ ] 발표 뒤: Supabase Auth 익명 로그인 IP당 한도 150/h → 30으로 되돌려도 됨

### 클라우드
- Supabase `ckddkgjnajlcccfidyok` (서울, Postgres 17). 익명 로그인 켬(IP당 150/h). `apps/mobile/.env`가 이 프로젝트를 가리킴
- `ANTHROPIC_API_KEY`는 프로젝트 Secrets에만 (로컬 `supabase/functions/.env`는 로컬 serve 전용)
- 함수 재배포: `supabase functions deploy --project-ref ckddkgjnajlcccfidyok --use-api`
- 원격 스모크: `set -a; source apps/mobile/.env; set +a` 뒤 `SUPABASE_URL=$EXPO_PUBLIC_SUPABASE_URL SUPABASE_PUBLISHABLE_KEY=$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY SMOKE_EXPECT_LLM=1 ./supabase/scripts/smoke-capture.sh` (URL을 안 주면 로컬 `supabase status`를 읽음)
- 개발용 고정 계정·실기기 설치 방법은 `apps/mobile/README.md`

---

## 1. 진행 순서

| 순서 | 작업 | 상태 |
| --- | --- | --- |
| 1~6 | 뼈대·DB·공유 확장·analyze·검토·퀴즈·알림·목록·설정·온보딩·3차 피드백·언어별 처리 | ✅ |
| 7 | 관리자 웹 | ✅ (별도 레포) |
| 8 | **기능 동결** → 시뮬레이터·실기기 QA, 버그 수정 | 지금 여기 |
| 9 | Android APK | ⏳ |
| 10 | 마무리, 발표 준비, 제출 | |

- 늦어지면 빼는 순서: F3 → F4 → 앱 안 사진 추가 → F2. F1 → F5 → F6 → F7 → F8은 끝까지 지킴
- Claude Code effort: 기본 medium. 마이그레이션·RLS·공유 확장·프롬프트·채점은 high

---

## 2. 범위

| 우선 | 흐름 | MVP 버전 |
| --- | --- | --- |
| Must | F0 온보딩 | 학습 언어(여러 개) → 레벨(언어마다, '잘 모르겠어요'는 A1 + 자동 레벨) → 저장하는 법 → 자동 저장 → 알림(하루 횟수). 익명 계정은 마지막 '시작하기'에서 만듦(12/17) |
| Must | F1 텍스트 공유 | iOS 공유 확장 · Android 공유 받기·텍스트 선택 메뉴 'PQRST에 저장'(12/17). 1문장·300자 이하면 바로 전송. 2문장 이상이거나 300자 초과면 1-3 문장 고르기, '직접 고치기' → 1-3b. 전송 후 "보냈어요" 자동 닫힘 |
| Must | F2 스크린샷 공유 | OS 크롭·마크업(선택) → 공유 → 바로 전송. 이미지 통째로 분석 |
| Must | 앱 안 추가 | 홈 입력칸에 문장 붙여넣기 + 사진 추가 → 같은 `/capture` |
| Must | F5 검토 | 언어별 칩(전체·언어별). 분석 중·완료·실패(빨간 테두리·글씨)·중복 상태, 실패는 "다시 시도", 스크린샷은 '인식 영역 다시 지정' → 재분석. 원문 뜻만 기본 체크, 쉬운 단어 접기, 뜻 글자 수정, 5-4 직접 입력(AI가 뜻 채움) |
| Must | F6 오늘의 퀴즈 | 플래시카드·빈칸(아래 문장 번역)·작문. 정답/오답 2단계(악센트·띄어쓰기·가나 차이는 정답 + 올바른 표기, zh는 한자로만). 결과 "오늘 푼 문제 N개 · 만든 문장 N개" + 오늘 목표. **streak은 오늘 목표(하루 문제 개수)를 채워야 연장**. 남은 문제가 없으면 '추가 학습하기'(기한 전 카드) |
| Must | F7 재저장 | 7-2 팝업 하나: "이미 저장된 표현이에요." / "새 뜻이 추가됐어요", 버튼 '확인'. 문맥 추가·Again은 서버가 처리 |
| Must | F8 복습 알림 | 로컬 알림. 사용자는 하루 횟수(2~5)·방해 금지(기본 23–08)·Streak 알림만 정함. 기준 = 최근 14일 학습 시작 중앙값(3일 미만 19:30), 나머지는 08–21시 구간에 균등(2시간 간격), 학습한 날은 안 보냄. Streak 3일↑이면 21:00·22:30·23:30, 방해 금지에 걸리면 방해 금지 시작 30분 전 한 번만 (12/17·18) |
| Must | F9 저장 목록·설정 | 목록·정렬·표현 상세·뜻·팁 편집·뜻 삭제·뜻 추가(편집에선 저장 때 반영, 추가한 뜻도 AI 문제). 설정은 계정(DB)에 저장: 학습 언어 순서, 언어별 레벨, 하루 문제 개수 5~30, 학습 전 검토 안내, 알림. 계정: 이메일 연결(백업)·이메일로 불러오기 |
| Must (내부) | 관리자 웹 | 지표 대시보드·사용자·캡처 원문·LLM 비용 (§7) |
| Must (배포) | Android APK | 같은 Expo 코드, iOS와 같은 UI. 공유 받기 있음 (§9) |
| Should | F4 즉석 질문, F3 JSON 가져오기, Android 분석 완료 푸시 | 안 함 |
| 제외 | 오늘의 추천 탭, 홈 위젯, Voice to text, 새 콘텐츠 추천, MCP 연동, 햄버거 메뉴, 6-5 플래시카드 평가 고치기, TestFlight, 사용자 웹(대체 코드는 `apps/mobile/legacy/web`) | |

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
| `analyze` | 언어 자동 인식(extract_v3)·추출·뜻 매칭, 중복 재저장·자동 저장. `/analyze` retry, 멀티파트 이미지면 '인식 영역 다시 지정' |
| `confirm` | 검토 확정 → `apply_confirm` RPC → 첫 AI 문제 백그라운드 |
| `grade` | 규칙 채점 → 실패 시 Haiku low(작문 피드백 같이), FSRS 계산, 다음 AI 문제 백그라운드 |
| `define` | 5-4 직접 입력한 표현의 뜻 1개 생성 (Haiku low) |
| `sense-items` | 9-3·9-4 직접 추가한 뜻의 예문 문제(b·d) + 첫 AI 문제(c·e) (12/17) |

- 모든 LLM 호출은 `_shared/llm.ts` 한 곳 → `llm_calls`에 토큰·비용 기록, 하루 예산 상한(`app_settings.llm_daily_budget_usd`, 기본 $1)을 넘으면 호출 안 함
- FSRS는 서버가 계산(ts-fsrs **5.4 고정**). 앱은 카드·채점 기록을 직접 못 씀
- 쓰기 규칙: 읽기는 RLS, 쓰기는 Edge Function(service_role)·security definer RPC. 앱이 직접 쓰는 건 칸 단위로만 (`schema.md` §5)
- 인증: 앱은 Supabase 익명 로그인(온보딩 끝 '시작하기'에서 계정 생성, 12/17). 이메일 연결 = 같은 user id로 정식 계정(6자리 코드). 공유 확장은 기기별 capture token(DB엔 해시만). 모든 호출에 `apikey: <publishable>`. 모든 함수 `verify_jwt=false`, 호출자는 코드에서 확인
- 함수는 `withCors`(`_shared/cors.ts`, Allow-Origin `*`) — 사용자 웹 중단으로 지금은 브라우저 호출처가 없음
- 옮기기 쉽게: 비즈니스 로직은 `_shared/` 순수 함수, Supabase에 묶인 코드는 각 함수 `index.ts`·`deps.ts`에만, 집계는 DB view·RPC로

---

## 4. 역할

| 사람 | 역할 |
| --- | --- |
| 정현우 (Mac) | 구현 대부분 (Claude Code). PR 셀프 머지 전 팀원 한 명이 훑어보기 |
| Mac 팀원 | 시뮬레이터 QA, 화면·문구 검토, 실기기 확인 |
| Windows 팀원 | 추출 평가 세트(H2) 30문장 + 기대 결과, Supabase 대시보드로 데이터 확인, Android QA |

---

## 5. 레포·배포

```
PQRST/
├─ apps/mobile/   # Expo Router 앱 + 공유 확장 타깃(targets/share)
├─ supabase/      # config.jsonc, migrations, functions, tests/db, scripts
├─ docs/          # plan.md, schema.md, questions.md, questions/
└─ .github/workflows/ci.yml
```
- PR 기반, `main` 직접 수정 금지. 브랜치 `feat/…`·`fix/…`
- env: `supabase/functions/.env`(로컬 비밀값) · `apps/mobile/.env`(`EXPO_PUBLIC_*`만) · 관리자 레포 `.env.local` + Vercel. 비밀값과 공개값을 섞지 않음
- CI: functions(deno) · supabase(로컬 스택에서 db lint + DB 테스트 + 스모크) · app(타입·린트·테스트·iOS 번들) · deploy(`main` → `db push` + `functions deploy`)
- Supabase CLI 3.x는 설정 파일이 `supabase/config.jsonc`

### iPhone 우선 (유료 Apple 계정 없음)
- 개발은 iOS 시뮬레이터(`npx expo run:ios`). Expo Go는 공유 확장이 안 돼서 안 씀
- 무료 Personal Team: 번들 ID·App Group에 `APP_VARIANT` 접미사(`com.pqrst.app.<이름>`), 7일마다 재설치, 원격 푸시 불가(분석 완료는 홈 탭 배지). App Group은 Personal Team 서명에서 동작 확인(12/15)
- 홈 화면 이름은 `PQRST`(접미사 없음, 번들 ID만 사람별)
- 외부 사람 iPhone엔 설치 불가 → H1(공유) 검증은 팀원 iPhone 기록 중심, 외부 사람은 Android APK

---

## 6. 가설 지표

| 가설 | 지표 | 이벤트·데이터 |
| --- | --- | --- |
| H1 공유가 편한가 | 공유 → 전송 완료율, 1-3 취소율·고른 문장 수, 300자 초과 뒤 이탈, 전송 뒤 앱 연 비율 | `share_opened`·`share_selection`·`share_over_limit`·`share_sent`·`share_cancelled`·`app_opened` |
| H2 추출이 맞는가 | 수정 없이 확정한 비율, 뜻 수정·직접 입력·뜻 추가 비율 | `review_confirmed`, `sense_edited`, `candidates.edited·origin` |
| H3 LLM 연동 | 사용자당 JSON 가져오기 수 | F3 안 해서 없음 |
| H4 복습이 이어지나 | D1·D3·D7 퀴즈 완료율, 재저장 비율 | `quiz_completed`, `resave_detected`, `review_logs` |

앱 이벤트에는 `props.platform`(ios·android·web)이 붙음. 서버가 남기는 이벤트엔 없음.

---

## 7. 관리자 웹 · LLM 비용

| 항목 | 결정 |
| --- | --- |
| 위치 | 별도 개인 레포 `HYE0NU/PQRST_admin`, 개인 Vercel Hobby (Hobby는 org private 레포를 Git 연동으로 배포 못 해서 분리). 읽는 테이블·view는 `schema.md` §7.1 |
| 인증 | Supabase 이메일 로그인 + `app_metadata.role = 'admin'`, 아니면 403 |
| 데이터 | 서버에서만 secret 키로 `admin` 스키마 view를 읽음. secret 키는 브라우저 번들 금지(`NEXT_PUBLIC_` 금지) |
| 관리자가 바꾸는 것 | 통계 제외(개발 계정·사용자별), 적응형 레벨 수치, 하루 LLM 상한·환율 — 모두 `app_settings` |
| 비용 | 학교 Anthropic Console을 못 봐서 `llm_calls`에 직접 기록 |
| 개인정보 | MVP 기간엔 원문 열람 검토 안 함. 정식 서비스 전 D8·D9와 같이 재검토 |

### 적응형 레벨 수치 (`app_settings.adaptive_level`)
| 항목 | 값 |
| --- | --- |
| 첫 조정 | 채점(규칙·LLM) 20개 이상 |
| 쿨다운 | 마지막 변경 뒤 7일 + 새 채점 20개 |
| 올림 | 최근 30개 정답률 ≥ 85% 그리고 현재 레벨 이상 카드 정답률 ≥ 75% (10개 이상) |
| 내림 | 최근 30개 정답률 < 50%, 또는 < 70%이면서 쉬운 단어를 펼쳐 저장한 비율 ≥ 30% |
| 폭·범위 | 한 번에 한 단계, A1~B2 |

평가는 퀴즈 세션 완료(`complete_quiz_session`) 때. 바뀌면 다음 앱 열기 때 토스트.

---

## 8. 분석 출력·언어별 처리 (마이그레이션 v3)

- 출력 형식 `extract_v2`: 최상위 `contexts[]`(문장·번역·잘림 여부) + 후보는 `context_id`로 가리킴. 난이도·문법(`grammar`)·읽기(`reading`)·팁(`tip`)은 **뜻 단위**(papel 종이 A1 / 역할 B1)
- `kind`: word·phrase·idiom. 잘린 문장이면 저장 문맥 문제(b·d)를 안 만듦
- ja·zh: 뜻 매칭 n-gram을 글자 단위 1~4자로, 정규화 NFKC(전각·반각 같게). 채점은 가나만 쓴 답·병음 답도 정답(성조 무시), 읽기는 기본형 기준
- 레벨은 ja·zh도 CEFR 하나 (JLPT·HSK 안 씀)

---

## 9. Android APK (EAS Build)

- `eas.json` `preview` 프로필(`distribution: internal`, apk, `APP_VARIANT=preview`) → `eas build -p android --profile preview` → 설치 링크. Expo 계정 필요, 무료 대기열
- iOS 전용 부품(`@expo/ui` SwiftUI 시간 고르기)만 `*.ios.tsx`. 슬라이더·토글은 두 플랫폼 같은 납작한 컴포넌트, Android 시간은 직접 만든 휠. 스크린샷 확대도 같음(12/17)
- 공유 받기: `modules/share-intent`(로컬 Expo 모듈) + `plugins/withShareIntent.js` — SEND(text/plain·image/*)·PROCESS_TEXT → `/share` 화면 → 보낸 뒤 원래 앱으로. 로컬 APK 빌드 확인(12/17), 실기기 확인 필요
- 로컬 알림 있음(Android 13+ 권한)
- 끝났다는 기준: 에뮬레이터 또는 Android 폰에 설치해서 한 바퀴 + 알림 예약 확인
- iOS는 지금대로 팀원 iPhone Personal Team, 발표 직전 재설치. `eas.json` `production` 프로필은 유료 계정이 생기면 TestFlight용

발표 때 보여줄 것: 팀원 iPhone 공유 데모 + (여유 있으면) APK 링크.

---

## 10. 리스크

| 리스크 | 대응 |
| --- | --- |
| iOS 외부 배포 불가 | 팀원 iPhone 기록으로 H1 검증, 외부 사람은 Android APK |
| 발표장 같은 IP에서 익명 로그인 몰림 | 익명 로그인 IP당 150/h. 청중이 몰리면 LLM 하루 상한($1)이 먼저 걸릴 수 있음 → 발표 날 관리자 웹 비용 화면 확인 |
| 시뮬레이터와 실기기 차이(확장 메모리) | 실기기 확인, 이미지는 업로드 전 축소(긴 변 1600px) |
| 뜻 매칭 오판 | "애매하면 새 뜻". 잘못 쪼갠 건 나중에 합칠 수 있음 |
| effort medium으로 추출 품질 하락 | 평가 세트로 비교, 떨어지면 high (상수 한 줄) |
| Edge Function 한계 | 지금은 LLM 대기 위주라 여유. 546·CPU 초과가 보이면 그 함수만 분리 |
| 무료 Supabase 프로젝트 일시정지 | 테스트 공백 뒤·발표 전 대시보드 확인 |
| 로컬에선 백그라운드 분석이 끝까지 안 돎 | `analyzing`에 멈추면 클라우드에서 확인 |
| 실기기 프로비저닝 프로필 만료(7일) | 발표 직전 재설치 |
| 익명 계정이라 배포본 앱을 지우면 기록이 사라짐 | 팀원은 개발용 고정 계정으로 해결. 배포본은 그대로 |

---

## 부록. 확정된 결정

- 2차 피드백(12/12): 2-4 '문질러 선택' 삭제, 7-4 삭제 → 7-2 하나, 채점 2단계, 상태 라벨 삭제, 9-4 뜻 추가, 온보딩 건너뛰기 허용. 확정 문구 — 0-2 "앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요.", 8-1 "○○, 기억나시나요? 지금 복습하러 가기", 8-2 "연속 N일째! 오늘 안에 복습을 마무리해주세요"
- 12/13: 스키마 D1~D12 확정, 관리자 웹을 MVP 기간에 만들기, 캡차 대신 하루 LLM 예산 상한, 정식 로그인 없음(익명만), 탭 3개(홈·저장 목록·설정, 검토는 홈 버튼으로)
- 12/15: 본체 레포를 org `Pulse-PQRST/PQRST`로 이전, 관리자 웹 분리, 사용자 웹 배포 중단
- 12/17 (questions.md 팀 검토 + 4차 피드백): 검토 목록 언어별 분류(홈 숫자·배지는 전체), 학습 전 검토 안내(설정, 기본 켬), 검토에서 뜻을 고치면 AI 팁은 버리고 팁은 편집에서 고칠 수 있음, 6-5 '오늘 푼 문제', 오늘 목표를 채워야 streak, 알림 권한 '설정 열기', 직접 추가한 뜻도 AI 문제, 편집의 뜻 추가는 저장 때 반영, 온보딩은 저장하는 법을 자동 저장 앞으로, zh는 한자로만 채점, 슬라이더 햅틱·눈금, 알림 체계 개편(9·10번), Android UI를 iOS와 같게·Android 공유 받기, 공유 확장 이름 PQRST·온보딩 전 공유 문구 "초기 설정 필요. 앱을 한 번 열어 주세요.", 남은 문제 없으면 '추가 학습하기', 스크린샷 확대 통일, 토글·슬라이더 납작하게, 익명 계정은 온보딩 끝에서 만들고 onboarding_step 지표 제거, 웹 대체 코드는 legacy로, 언어 자동 인식·첫 글자 소문자, 퀴즈 빈칸 아래 번역, 뜻 삭제, 인식 영역 다시 지정, 실패 표시 강조, 이메일 연결(백업). 열린 판단은 `docs/questions/feat-feedback-round4.md`
- 12/18: Streak 알림이 방해 금지에 걸리면 방해 금지 시작 30분 전에 한 번만 (기본 방해 금지 23:00이면 22:30 한 번)
- 계획과 달라진 구현: FSRS는 앱이 아니라 서버, `grade`가 작문 피드백 같이, 공유 확장은 `expo-targets`, capture token은 App Group UserDefaults
- 지난 상세(피드백별 원인·작업 기록)는 git 기록의 이전 `docs/plan.md`
