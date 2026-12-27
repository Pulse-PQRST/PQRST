# MVP 계획 (가칭 PQRST)

- MVP 마감: 2026-12-19 (토). 지금은 Cycle 3(배포·지표 측정)이다.

| 기한 | 할 일 |
| --- | --- |
| Wave 5: 12/26(토) 자정 | North Star Metric·KPI 정하기, 로그 셋업, 홍보 시작 |
| Wave 6: 1/2(토) 자정 | 전환율이 가장 낮은 단계를 고치고 다시 측정 |
| 성과교류회: 1/9(토) 14시 | 발표 6분, 피드백 4분 |

- 계획의 정본은 이 파일이다. 데이터 구조는 `docs/schema.md`, 사람이 정할 것은 `docs/questions.md`와 `docs/questions/`에 있다.

### 판단 원칙
1. 애매하면 뺀다. 공유, 저장, 복습이 돌아가면 나머지는 제외한다.
2. 디자인은 최소로 한다. 꾸미지 않은 심플한 기본 컴포넌트와 OS 기본 동작을 쓴다. 직접 만든 납작한 컨트롤도 된다.
3. "예쁜가"보다 "동작하는가, 헷갈리지 않는가"를 본다.
4. 화면과 문구는 가볍게 정하고, DB 구조와 데이터 수집만 신중하게 정한다.

---

## 0. 지금 상태 (12/26 기준)

Must 범위 코드는 모두 들어갔고, 시뮬레이터와 실기기(iPhone 16 Pro)에서 주요 흐름을 확인했다.

| 영역 | 상태 |
| --- | --- |
| DB | `schema.md` 표의 마이그레이션. main에 머지하면 CI가 클라우드에 올린다. |
| Edge Functions | `capture`, `analyze`, `confirm`, `grade`, `define`, `sense-items`, `link-email`, `delete-account`, `mcp`. `main`에 머지하면 CI가 DB와 함께 배포한다(12/25부터) |
| 앱 (Expo SDK 58) | F0, F1, F2, F5~F9, 앱 안 추가, 태그(12/26). 12/25~26 변경은 Android 폰에서만 봤고 iOS는 아직이다 |
| 앱 배포 | 아직 없음. EAS 프로젝트도 연결 전이다(`app.config.ts`에 `projectId` 없음) |
| 관리자 웹 | 별도 개인 레포 `HYE0NU/PQRST_admin`. 가설 판정, 온보딩 퍼널, 주 단위 리텐션, 받은 의견 |
| 사용자 웹 | 배포 안 함. 임시 버전은 보관 레포 `HYE0NU/PQRST_web_legacy`에만 |
| Claude 연동 (F3) | JSON 가져오기 대신 MCP 서버로 구현, 배포함. 연결 테스트 남음(`mcp.md`) |
| 안 함 (Should) | F4 즉석 질문, Android 분석 완료 푸시, 관리자 '다시 분석' |

### 최우선: 배포 전에 개인 기기에서 확인
테스터에게 보내기 전에 우리 폰에 먼저 깔아 본다. EAS나 유료 Apple 계정이 없어도 된다.

설치
- iPhone: `APP_VARIANT=<이름> npx expo run:ios --device <UDID> --configuration Release`
- Android: `APP_VARIANT=<이름> npx expo run:android --variant release`
- 이때 만든 계정도 테스터로 세니까 관리자 웹에서 '통계에서 빼기'를 눌러 둔다.

둘 다
- [ ] 온보딩부터 회원가입까지. 기본 덱이 들어오는지, 앱을 껐다 켜도 로그인이 유지되는지
- [ ] 문장을 저장해서 검토하고 퀴즈까지 풀기. 작문 힌트, 번역의 굵은 글씨, 요미가나는 12/25~26에 바뀌었다
- [ ] 태그가 자동으로 붙는지. 내 태그를 만들어 붙였다 떼고, 저장 목록에서 그 태그로 골라 보기
- [ ] 같은 단어를 또 저장해도 하나로 남는지. `low-key`와 `lowkey`처럼 표기만 다른 것도
- [ ] 의견 보내기, 계정 삭제
- [ ] 알림이 정말 오는지, 방해 금지 시간을 휠로 바꿀 수 있는지, 스크린샷이 두 손가락으로 확대되는지

iPhone
- [ ] Safari에서 글 공유, 용량 큰 사진 공유, 글자 크기를 키운 채 공유 시트 열기
- [ ] 12/25~26에 바뀐 화면 전부. Android 폰에서만 봤다

Android
- [ ] 글과 사진 공유, 글자 선택 메뉴의 'PQRST에 저장'. 보낸 뒤 원래 앱으로 돌아오는지
- [ ] 긴 문구가 단어 중간에서 끊기지 않는지, 뒤로 버튼

### 남은 일
- [ ] iOS 첫 빌드를 올려 팀원끼리 써 보기(TestFlight 내부, §9). EAS 연결과 빌드는 Apple 계정 주인이 한다
- [ ] 바로 베타 심사를 넣고, 통과하면 테스터에게 공개 링크 보내기(TestFlight 외부, §9). 7일을 지켜보고 1/9에 발표하려면 테스터가 1/2까지는 깔아야 한다
- [ ] Android APK 빌드와 설치 확인(§9)
- [ ] 설치 안내(`install-guide/install-guide.html`)에 TestFlight 링크, APK 링크, 문의처를 넣고 `build.sh`로 PDF를 다시 만들어 테스터에게 보내기
- [x] 관리자 웹에서 Key Result 3도 판정하게 하기(§6.1)
- [x] 온보딩 중간 이탈 기록(`install_events`), 리텐션 주 단위 집계(`admin.retention_weekly`), 온보딩 끝에서 회원가입
- [x] 관리자 웹에 온보딩 퍼널, 주 단위 리텐션, 받은 의견(`feedback`) 화면 추가
- [ ] 팀원 계정 통계 제외
- [ ] MCP 연결 테스트
- [ ] 개인정보처리방침 빈칸 채우고 배포한 뒤 앱에 주소 넣기(`apps/oauth-consent/README.md`). 외부 테스트 전까지
  - 할 일은 `docs/privacy-handoff.md`, 동의서 초안은 `docs/privacy-consent.md`에 있다. 삭제는 즉시 삭제로 한다(12/27)
- [ ] 앱 다시 빌드(expo-haptics, Android share-intent)
- [ ] 시뮬레이터에서 더 볼 화면: 설정 알림, 편집, 영역 다시 지정, 추가 학습, 5-4 뜻 자동 채움, 검토 연필, 6-5 간격, 공유 시트 1-3, 플래시카드 예문·읽기, 라이트·다크
- [ ] 스토어에 정식으로 올릴 때: 가입을 강제하면 심사에서 걸릴 수 있다(`EXPO_PUBLIC_ALLOW_GUEST=1`로 풀 수 있음). Play 스토어는 계정 삭제를 요청하는 웹 페이지도 있어야 한다
- [ ] 추출 품질(H2). 12/14 결정대로 지금 구현을 두고, 프롬프트 개선은 팀원 담당
  - 평가 문장 30개, ja·zh 몇 개, `questions.md`의 품질 문제를 같이 본다.
  - 목표: 문장 하나에 5초 이하(`llm_calls.latency_ms`)
- [ ] `questions.md`, `questions/*.md` 열린 항목 답. 답이 없으면 적힌 기본값대로
- [ ] 발표 뒤: Supabase Auth 익명 로그인 IP당 한도를 150/h에서 30으로 되돌려도 됨

### 클라우드
- Supabase 프로젝트는 `ckddkgjnajlcccfidyok`(서울, Postgres 17)이다. 익명 로그인을 켰다(IP당 150/h). `apps/mobile/.env`가 이 프로젝트를 가리킨다.
- `ANTHROPIC_API_KEY`는 프로젝트 Secrets에만 있다. 로컬 `supabase/functions/.env`는 로컬 serve 전용이다.
- `main`에 머지하면 CI deploy 잡이 DB와 함수를 올리고 클라우드 스모크를 돌린다. 자동 배포를 끄려면 GitHub 변수 `SUPABASE_PROJECT_REF`를 지운다. 손으로 할 때는 아래를 쓴다.
  - DB: `supabase db push --remote=ckddkgjnajlcccfidyok` (먼저 `--dry-run`). CLI 3부터 `--remote`를 빼면 로컬 DB에 적용된다.
  - 함수: `supabase functions deploy --remote=ckddkgjnajlcccfidyok`
- 원격 스모크: `set -a; source apps/mobile/.env; set +a` 뒤 `SUPABASE_URL=$EXPO_PUBLIC_SUPABASE_URL SUPABASE_PUBLISHABLE_KEY=$EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY SMOKE_EXPECT_LLM=1 ./supabase/scripts/smoke-capture.sh`. URL을 주지 않으면 로컬 `supabase status`를 읽는다.
- 테스트 계정과 실기기 설치 방법은 `apps/mobile/README.md`에 있다.

---

## 1. 진행 순서

| 순서 | 작업 | 상태 |
| --- | --- | --- |
| 1~6 | 뼈대, DB, 공유 확장, analyze, 검토, 퀴즈, 알림, 목록, 설정, 온보딩, 3차 피드백, 언어별 처리 | ✅ |
| 7 | 관리자 웹 | ✅ (별도 레포) |
| 8 | 개인 기기에 빌드해서 QA, 버그 수정 | 지금 여기 |
| 9 | iOS TestFlight, Android APK | ⏳ |
| 10 | 마무리, 발표 준비, 제출 | |

- 늦어지면 F3, F4, 앱 안 사진 추가, F2 순서로 뺀다. F1, F5, F6, F7, F8은 끝까지 지킨다.
- Claude Code effort는 기본 medium이다. 마이그레이션, RLS, 공유 확장, 프롬프트, 채점은 high로 한다.

---

## 2. 범위

| 우선 | 흐름 | MVP 버전 |
| --- | --- | --- |
| Must | F0 온보딩 | 학습 언어(여러 개), 언어별 난이도, 언어별 관심사(기본 덱), 저장하는 법, 자동 저장, 알림(하루 횟수), 회원가입 순서. '잘 모르겠어요'는 A1에서 시작해 레벨을 자동으로 맞춘다. 계정은 마지막 회원가입 단계에서 만든다. 그다음 AI 전송 안내에 동의해야 홈으로 간다. 로그인으로 들어온 사람과 전부터 쓰던 사람도 한 번 본다. 동의하지 않으면 계정 삭제만 할 수 있다. |
| Must | F1 텍스트 공유 | iOS는 공유 확장, Android는 공유 받기와 텍스트 선택 메뉴 'PQRST에 저장'. 1문장이고 300자 이하면 바로 보낸다. 2문장 이상이거나 300자를 넘으면 1-3에서 문장을 고르고, '직접 고치기'를 누르면 1-3b로 간다. 보낸 뒤 "보냈어요"를 띄우고 저절로 닫힌다. Android는 10,000자까지 받고 넘으면 앞부분만 가져온다. 사진은 50MB까지. |
| Must | F2 스크린샷 공유 | OS 크롭·마크업(선택) 뒤 공유하면 바로 보낸다. 이미지를 통째로 분석한다. |
| Must | 앱 안 추가 | 홈 입력칸에 문장을 붙여넣거나 사진을 추가한다. 같은 `/capture`로 보낸다. |
| Must | F5 검토 | 언어별 칩(전체, 언어별). 상태는 분석 중, 완료, 실패, 중복. 실패는 빨간 테두리와 글씨로 보이고 "다시 시도"할 수 있다. 스크린샷은 '인식 영역 다시 지정'으로 다시 분석한다. 원문 뜻만 기본 체크, 쉬운 단어는 접음. 뜻 글자를 고칠 수 있고, 5-4에서 직접 입력하면 AI가 뜻을 채운다. |
| Must | F6 오늘의 퀴즈 | 플래시카드, 빈칸(아래에 문장 번역), 작문. 채점은 정답·오답 2단계. 악센트, 띄어쓰기, 가나만 다르면 정답으로 보고 올바른 표기를 보여 준다. zh는 한자로만 채점한다. 빈칸은 뜻이 같고 문장에 맞으면 다른 말도 정답이고, 작문은 표현을 맞는 뜻으로 썼으면 관사·시제 같은 실수가 있어도 정답이다(고칠 점은 알려 준다). 기준은 `prompts/grade_v2.ts`에 있고, 바꾸면 `supabase/scripts/eval-grade.ts`로 확인한다. 결과는 "오늘 푼 문제 N개 · 만든 문장 N개"와 오늘 목표. streak은 오늘 목표(하루 문제 개수)를 채워야 늘어난다. 남은 문제가 없으면 '추가 학습하기'(기한 전 카드) |
| Must | F7 재저장 | 7-2 팝업 하나. "이미 저장된 표현이에요." 또는 "새 뜻이 추가됐어요", 버튼 '확인'. 문맥 추가와 Again은 서버가 처리한다. |
| Must | F8 복습 알림 | 로컬 알림. 사용자는 하루 횟수(2~5), 방해 금지(기본 23~08시), Streak 알림만 정한다. 기준 시각은 최근 14일 학습 시작 시각의 중앙값이고, 기록이 3일 미만이면 19:30이다. 나머지는 08~21시 사이에 고르게 나누고 2시간 간격을 둔다. 학습한 날은 보내지 않는다. Streak이 3일 이상이면 21:00, 22:30, 23:30에 보낸다. 이 중 하나라도 방해 금지에 걸리면 방해 금지 시작 30분 전에 한 번만 보낸다. |
| Must | F9 저장 목록·설정 | 목록, 정렬, 표현 상세, 뜻·팁 편집, 뜻 삭제, 뜻 추가. 편집의 뜻 추가는 저장 때 반영되고, 추가한 뜻도 AI 문제를 만든다. 설정은 계정(DB)에 저장한다: 학습 언어 순서, 언어별 레벨, 하루 문제 개수 5~30, 학습 전 검토 안내, 알림. 계정: 이메일 연결(백업), 연결된 앱 끊기(Claude), 로그아웃(이메일 계정만), 계정 삭제(프로필 시트 맨 아래, 확인 창 한 번). 의견 보내기(맨 아래, `feedback` 표에 쌓임). 온보딩 첫 화면: 로그인. 기본 덱: 언어·난이도마다 주제 덱 4개, 30개씩. 태그: 새 표현에 기본 태그 6개를 자동으로 붙이고, 직접 만든 태그도 쓴다. 저장 목록에서 태그로 골라 본다. 홈과 저장 목록에서 추가 |
| Must (내부) | 관리자 웹 | 지표 대시보드, 사용자, 캡처 원문, LLM 비용 (§7) |
| Must (배포) | iOS TestFlight, Android APK | 같은 Expo 코드, 같은 UI. Android도 공유 받기 있음 (§9) |
| Should | F3 Claude 연동(MCP) | JSON 가져오기 대신 구현. 저장, 오늘 복습할 카드 조회 (`mcp.md`) |
| Should | F4 즉석 질문, Android 분석 완료 푸시 | 안 함 |
| 제외 | 오늘의 추천 탭, 홈 위젯, Voice to text, 새 콘텐츠 추천, 햄버거 메뉴, 6-5 플래시카드 평가 고치기, 사용자 웹(대체 코드는 `apps/mobile/legacy/web`) | |

F 번호는 Notion User Flow를 묶은 순서라 사용 순서와 다르다. Figma, 브랜치, 코드가 모두 이 번호를 써서 그대로 둔다. 사용 순서는 F0 → F1·F2·앱 안 추가 → F5 → F7 → F6 → F8 → F9다.

지원 언어는 영어·스페인어·프랑스어·일본어·중국어다. 모국어(뜻 풀이)는 한국어다.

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
           [analyze] Haiku 5.5 effort high 1회 (+ 뜻 매칭 보조 low)
             입력: 원문/이미지 + 그 언어 레벨 + 겹치는 기존 뜻 목록
             출력: 문맥 목록, 후보 표현, 뜻(기존 뜻 ID 또는 새 뜻), 난이도·문법·읽기
                     │
       중복 뜻 → 재저장(Again) · 자동 저장 켬 → 저장(배지 없음, 목록에 '저장됨 · N개') · 끔 → 검토 목록 + 홈 배지
                     ▼
           [confirm] 저장 → 바로 만드는 문제(a·b·d) → 백그라운드 AI 문제(c·e) Haiku low
                     ▼
           [Postgres + RLS] ← 앱(Expo Router, supabase-js)
                            ← 관리자 웹(Next.js on Vercel, admin view)
```

| 함수 | 역할 |
| --- | --- |
| `capture` | 텍스트(300자 이하)나 이미지를 받아 `captures`에 넣고 202로 답한 뒤 백그라운드로 analyze를 부른다. |
| `analyze` | 언어 자동 인식과 추출(extract_v6), 뜻 매칭. 중복이면 재저장, 자동 저장이 켜져 있으면 저장한다. `/analyze`로 다시 시도할 수 있고, 멀티파트 이미지가 오면 '인식 영역 다시 지정'으로 처리한다. |
| `confirm` | 검토를 확정한다. `apply_confirm` RPC를 부르고 첫 AI 문제를 백그라운드로 만든다. |
| `grade` | 규칙으로 채점하고, 안 되면 Haiku low로 채점한다(작문 피드백도 같이). FSRS를 계산하고 다음 AI 문제를 백그라운드로 만든다. |
| `define` | 5-4에서 직접 입력한 표현의 뜻 1개를 만든다 (Haiku low). |
| `sense-items` | 9-3·9-4에서 직접 추가한 뜻의 예문 문제(b·d)와 첫 AI 문제(c·e)를 만든다. |
| `link-email` | 익명 계정에 이메일·비밀번호를 붙인다(백업). 확인 메일 없이 바로 붙인다. |
| `delete-account` | 로그인한 사람의 계정, 기록, 이미지를 모두 지운다. 비용 기록(`llm_calls`)만 `user_id`를 비운 채 남는다. |

- 모든 LLM 호출은 `_shared/llm.ts` 한 곳을 거친다. `llm_calls`에 토큰과 비용을 기록하고, 하루 예산 상한(`app_settings.llm_daily_budget_usd`, 기본 $1)이나 한 사람 하루 상한(`llm_user_daily_budget_usd`, 기본 $0.2)을 넘으면 호출하지 않는다. `app_metadata.role`이 `admin`·`dev`인 계정은 한 사람 상한을 받지 않는다.
- FSRS는 서버가 계산한다(ts-fsrs 5.4 고정). 앱은 카드와 채점 기록을 직접 쓸 수 없다.
- 쓰기 규칙: 읽기는 RLS로 막는다. 쓰기는 Edge Function(service_role)과 security definer RPC가 한다. 앱이 직접 쓰는 것은 칸 단위로만 허용한다(`schema.md` §5).
- 인증
  - 앱은 Supabase 익명 로그인을 쓴다. 계정은 온보딩 마지막 단계에서 만든다.
  - 이메일과 비밀번호를 연결하면 같은 user id 그대로 정식 계정이 된다(`/link-email`). 본인 확인 메일은 보내지 않는다. 다른 기기에서는 이메일·비밀번호로 로그인한다.
  - 온보딩 마지막(7번째) 단계가 회원가입이다. 익명 계정을 만들고 바로 `/link-email`로 ID(이메일)·PW를 붙인 뒤 다시 로그인하고, 온보딩에서 고른 값을 저장한다. '가입 없이 시작하기'(익명)는 기본으로 숨긴다. 빌드 환경변수 `EXPO_PUBLIC_ALLOW_GUEST=1`로 켠다. 첫 화면에는 '로그인' 링크만 둔다.
  - 화면 문구는 'ID'(이메일 주소), 'PW'로 쓴다. 입력 검사는 ID가 이메일 형식인지만 본다. PW 6자 이상은 Supabase Auth 규칙이라 제출할 때 알려 준다.
  - 공유 확장은 기기마다 capture token을 쓴다. DB에는 해시만 저장한다.
  - 모든 호출에 `apikey: <publishable>` 헤더를 붙인다.
  - 모든 함수는 `verify_jwt=false`이고, 호출자는 코드에서 확인한다.
- 함수는 `withCors`(`_shared/cors.ts`, Allow-Origin `*`)로 감싼다. 사용자 웹을 내려서 지금은 브라우저에서 부르는 곳이 없다.
- 옮기기 쉽게 나눈다. 비즈니스 로직은 `_shared/`의 순수 함수로 둔다. Supabase에 묶인 코드는 각 함수의 `index.ts`, `deps.ts`에만 둔다. 집계는 DB view와 RPC로 한다.

---

## 4. 역할

| 사람 | 역할 |
| --- | --- |
| 정현우 (Mac) | 구현 대부분 (Claude Code). PR을 셀프 머지하기 전에 팀원 한 명이 훑어본다. |
| 프로젝트 보조 개발자 | 유료 Apple 계정 주인(12/25 확정). iOS 빌드와 TestFlight 업로드도 맡을 예정 |
| Mac 팀원 | 시뮬레이터 QA, 화면·문구 검토, 실기기 확인 |
| Windows 팀원 | 추출 평가 세트(H2) 30문장과 기대 결과, Supabase 대시보드로 데이터 확인, Android QA |

---

## 5. 레포·배포

```
PQRST/
├─ apps/mobile/   # Expo Router 앱 + 공유 확장 타깃(targets/share)
├─ supabase/      # config.jsonc, migrations, functions, tests/db, scripts
├─ docs/          # plan.md, schema.md, questions.md, questions/
└─ .github/workflows/ci.yml
```
- PR로 작업하고 `main`은 직접 고치지 않는다. 브랜치는 `feat/…`, `fix/…`.
- env 파일
  - `supabase/functions/.env`: 로컬 비밀값
  - `apps/mobile/.env`: `EXPO_PUBLIC_*`만
  - 관리자 레포 `.env.local`과 Vercel
  - 비밀값과 공개값을 섞지 않는다.
- CI 잡
  - functions: deno
  - supabase: 로컬 스택에서 db lint, DB 테스트, 스모크
  - app: 타입, 린트, 테스트, iOS 번들
  - deploy: `main`에 머지되면 `db push`와 `functions deploy`
- Supabase CLI 3.x는 설정 파일이 `supabase/config.jsonc`다.

### iPhone 우선
- 개발은 iOS 시뮬레이터(`npx expo run:ios`)에서 한다. Expo Go는 공유 확장이 안 돼서 쓰지 않는다.
- 개발 빌드는 각자 무료 Personal Team으로 한다. 그래서 생기는 제약
  - 번들 ID와 App Group에 `APP_VARIANT` 접미사를 붙인다(`com.pqrst.app.<이름>`).
  - 7일마다 다시 설치해야 한다.
  - 원격 푸시를 못 쓴다. 배포본에도 넣지 않는다. 분석 완료는 홈 탭 배지로 알린다.
  - App Group은 Personal Team 서명에서도 동작하는 것을 확인했다.
- 홈 화면 이름은 접미사 없이 `PQRST`다. 번들 ID만 사람마다 다르다.
- 팀 밖 사람에게는 TestFlight(iOS)와 APK(Android)로 배포한다(§9). H1(공유)은 두 플랫폼 사용자 기록으로 검증한다.

---

## 6. 지표

### 6.1 Cycle 3 목표

| 항목 | 내용 |
| --- | --- |
| North Star Metric | 1주 동안 직접 저장한 표현 중 다른 날 복습까지 이어진 표현 수 |
| 활성화 | 저장한 표현을 다른 날에 처음 복습 |
| 가설 1 저장 | 온보딩을 끝낸 사람이 7일 안에 서로 다른 3일 이상, 표현 5개 이상 저장한 비율. 성공 30% 이상, 실패 15% 미만 |
| 가설 2 복습 | 5개 이상 저장한 사람 중 3개 이상을 다른 날 복습한 비율. 성공 40% 이상, 실패 20% 미만 |
| Key Result 3 학습 효과 | 저장한 표현을 다른 날 다시 만났을 때, 그날 처음 푼 빈칸·작문을 맞힌 비율(사람별 중앙값). 성공 40% 이상, 실패 20% 미만. 채점이 엄격한 편이라 낮게 잡았다. 12/27에 채점 기준을 너그럽게 바꿔서(grade-v2) 그 전후 값은 바로 비교하지 않는다 |

- Key Result 3은 며칠 뒤에도 기억하는지를 본다. 원래 알던 표현도 섞이고 비교할 집단이 없어서, 앱 덕분이라고까지 말하지는 못한다. 되돌아갈지는 가설 1·2로 정한다.
- 성공과 실패 사이는 보류다. 기본 덱 표현은 세지 않고, 같은 표현은 하나로 센다.
- 관리자 웹 첫 화면이 이 기준으로 판정한다. 기준값은 관리자 웹 설정에서 바꾼다.
- 배포 대상, 채널, 되돌아가기 규칙은 노션 '출시 준비하기'에 있다.

### 6.2 MVP 때 세운 가설

| 가설 | 지표 | 이벤트·데이터 |
| --- | --- | --- |
| H1 공유가 편한가 | 공유 뒤 전송 완료율, 1-3 취소율과 고른 문장 수, 300자 초과 뒤 이탈, 전송 뒤 앱을 연 비율 | `share_opened`, `share_selection`, `share_over_limit`, `share_sent`, `share_cancelled`, `app_opened` |
| H2 추출이 맞는가 | 고치지 않고 확정한 비율, 뜻 수정·직접 입력·뜻 추가 비율 | `review_confirmed`, `sense_edited`, `candidates.edited`, `candidates.origin` |
| H3 LLM 연동 | MCP로 저장한 표현이 있는 사용자 수 | `captures.source = 'llm_import'` |
| H4 복습이 이어지나 | D1·D3·D7 퀴즈 완료율, 재저장 비율 | `quiz_completed`, `resave_detected`, `review_logs` |

앱 이벤트에는 `props.platform`(ios, android, web)이 붙는다. 서버가 남기는 이벤트에는 없다.

---

## 7. 관리자 웹, LLM 비용

| 항목 | 결정 |
| --- | --- |
| 위치 | 별도 개인 레포 `HYE0NU/PQRST_admin`, 개인 Vercel Hobby. Hobby는 org private 레포를 Git 연동으로 배포하지 못해서 분리했다. 읽는 테이블과 view는 `schema.md` §7.1 |
| 인증 | Supabase 이메일 로그인과 `app_metadata.role = 'admin'`. 관리자가 아니면 403 |
| 데이터 | 서버에서만 secret 키로 원본 테이블을 읽어 웹에서 계산한다. `admin` view는 이제 읽지 않지만 SQL로 보려고 남겨 뒀다(`schema.md` §7.1). secret 키는 브라우저 번들에 넣지 않는다(`NEXT_PUBLIC_` 금지). |
| 관리자가 바꾸는 것 | 통계 제외(개발 계정, 사용자별), 적응형 레벨 수치, 하루 LLM 상한, 환율. 모두 `app_settings` |
| 비용 | 학교 Anthropic Console을 못 봐서 `llm_calls`에 직접 기록 |
| 개인정보 | MVP 기간엔 원문 열람을 검토하지 않는다. 정식 서비스 전에 D8·D9와 같이 다시 본다. |

### 적응형 레벨 수치 (`app_settings.adaptive_level`)
| 항목 | 값 |
| --- | --- |
| 첫 조정 | 채점(규칙, LLM) 20개 이상 |
| 쿨다운 | 마지막 변경 뒤 7일, 그리고 새 채점 20개 |
| 올림 | 최근 30개 정답률 85% 이상, 그리고 현재 레벨 이상 카드 정답률 75% 이상(10개 이상) |
| 내림 | 최근 30개 정답률 50% 미만, 또는 70% 미만이면서 쉬운 단어를 펼쳐 저장한 비율 30% 이상 |
| 폭·범위 | 한 번에 한 단계, A1~B2 |

평가는 퀴즈 세션을 마칠 때(`complete_quiz_session`) 한다. 레벨이 바뀌면 다음에 앱을 열 때 토스트로 알린다.

---

## 8. 분석 출력, 언어별 처리 (마이그레이션 v3)

- 분석 출력 형식은 `extract_v2`에서 정했고, 지금 쓰는 `extract_v6`도 같다(후보 상한만 8에서 20으로). 최상위에 `contexts[]`(문장, 번역, 잘림 여부)가 있고, 후보는 `context_id`로 문맥을 가리킨다.
- 난이도, 문법(`grammar`), 읽기(`reading`), 팁(`tip`)은 뜻 단위로 둔다. 예: papel은 종이 A1, 역할 B1.
- 여러 프롬프트가 같이 쓰는 `LANG_NAMES`와 `Grammar`는 `_shared/prompts/common.ts`에 있다. 지난 버전 파일(extract_v1~v4)은 지웠다. 기록은 git과 `captures.prompt_version`에 남는다.
- `kind`는 word, phrase, idiom 중 하나다. 잘린 문장이면 저장 문맥 문제(b·d)를 만들지 않는다.
- ja·zh
  - 뜻 매칭 n-gram은 글자 단위 1~4자다. 정규화는 NFKC라서 전각과 반각을 같게 본다.
  - 채점은 가나만 쓴 답도 정답으로 본다. 중국어는 한자로 쓴 답만 정답이다(병음은 오답). 읽기는 기본형 기준이다.
  - 레벨은 ja·zh도 CEFR 하나만 쓴다. JLPT, HSK는 쓰지 않는다.

---

## 9. 배포 (EAS Build)

### iOS TestFlight
팀원은 내부 테스트로, 테스터는 외부 테스트의 공개 링크로 받는다(12/26 결정). 모르는 사람을 한 명씩 App Store Connect 사용자로 초대하기는 번거롭고, 초대가 3일이면 만료돼서다. 둘 다 같은 `production` 빌드를 쓴다. 유료 Apple 계정을 가진 사람의 팀으로 올리고, 번들 ID는 접미사 없는 `com.pqrst.app`이다.

| | 내부 테스트 | 외부 테스트 |
| --- | --- | --- |
| 대상 | 팀원 | 테스터 |
| 초대 | App Store Connect 사용자로 한 명씩 등록 | 공개 링크 하나 |
| 인원 | 100명까지. 개인 계정은 추가할 수 있는 사용자가 50명까지 | 10,000명까지 |
| Apple 베타 심사 | 없음 | 첫 빌드는 필요. 같은 버전의 다음 빌드는 생략될 수 있음 |

#### 처음 한 번 준비할 것
- [ ] 계정 종류(개인, 조직)를 확인한다. 주인은 프로젝트 보조 개발자다(12/25 확정). 개인 계정이면 추가한 사용자는 인증서와 번들 ID를 다룰 수 없어서([Apple 역할 안내](https://developer.apple.com/support/roles/)) 첫 빌드의 Apple 로그인은 계정 주인이 한다.
- [ ] EAS 프로젝트를 둘 Expo 계정을 정하고 `eas init`으로 연결한다. 빌드할 사람의 계정을 권한다. `app.config.ts`에 아직 `projectId`가 없고, 자동으로 적히지도 않는다. 나온 값을 `extra.eas.projectId`에 손으로 넣고 커밋한다(공개해도 되는 값).
- [ ] EAS 환경변수 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`를 production 환경에 넣는다. 방법은 루트 `README.md`의 Android 절과 같고 `--environment production`만 다르다.
- [ ] 앱과 공유 확장의 번들 ID, App Group을 그 Apple 팀에 등록한다.

#### 내부 테스트 (팀원)
1. `apps/mobile`에서 `eas build -p ios --profile production`을 돌린 뒤 `APP_VARIANT=production eas submit -p ios --profile production`으로 올린다. `APP_VARIANT`를 빼면 앱 설정이 개발용 ID로 읽힌다. App Store Connect에 앱이 생기면 그 숫자 ID를 `eas.json`의 `submit.production.ios.ascAppId`에 넣는다.
2. 팀원을 App Store Connect 사용자로 초대하고, TestFlight 내부 그룹을 만들어 추가한다. 역할은 Marketing이면 된다. 초대 메일은 3일 안에 수락해야 한다.
3. 팀원은 TestFlight 초대 메일을 iPhone에서 열어 설치한다.

- 끝났다는 기준: TestFlight로 설치한 앱에서 온보딩, Safari 공유, 복습, 알림까지 한 바퀴 돌린다.
- 다시 올릴 때는 빌드 번호가 달라야 한다. `eas.json`의 `production`에 `autoIncrement`가 있어서 EAS가 빌드마다 자동으로 올린다.
- 암호화 질문은 `app.config.ts`의 `ITSAppUsesNonExemptEncryption: false`로 미리 답했다. 앱이 HTTPS 통신만 쓰기 때문이다. 자체 암호화를 넣으면 이 값을 다시 확인한다.
- 빌드는 90일 동안 쓸 수 있다.

#### 외부 테스트 (테스터)
1. 내부 그룹을 만든 뒤에야 외부 그룹을 만들 수 있다. 팀원이 써 보고 큰 문제가 없으면 외부 그룹에 빌드를 넣어 바로 심사를 받는다. 심사가 며칠 걸릴지는 Apple이 알려 주지 않는다.
2. 통과하면 공개 링크를 만든다. 링크를 아는 사람은 누구나 깔 수 있으니 인원 제한을 걸어 둔다.
3. 설치 안내에 링크를 넣어 테스터에게 보낸다. 심사를 기다리는 동안 Android 테스터는 APK로 먼저 시작한다.

- 링크로 들어온 사람은 TestFlight에 이름이 나오지 않는다. 누가 쓰는지는 관리자 웹에서 본다.
- Xcode의 'TestFlight Internal Only'로 올린 빌드는 외부 테스트에 쓸 수 없다. 이 방식으로 올리지 않는다.
- 심사 전에 준비할 것
  - [ ] 저장한 글과 사진이 외부 AI로 간다는 안내와 동의(온보딩)
  - [ ] 심사용 로그인 계정
  - [ ] 앱 설명, 의견 받을 이메일, 연락처
  - [ ] 짧은 개인정보처리방침

### Android APK
- `eas.json`의 `preview` 프로필(`distribution: internal`, apk, `APP_VARIANT=preview`)로 `eas build -p android --profile preview`를 돌리면 설치 링크가 나온다. Expo 계정이 필요하고, 무료라 대기열이 있다.
- 플랫폼별로 나눈 부품은 시간 고르기(`TimePicker.ios.tsx`, `TimePicker.tsx`) 하나다. iOS는 `@expo/ui` SwiftUI 휠, Android는 직접 만든 휠이다. 슬라이더(`StepSlider.tsx`)와 토글은 두 플랫폼이 같은 납작한 컴포넌트를 쓴다. 스크린샷 확대도 같다.
- 공유 받기는 `modules/share-intent`(로컬 Expo 모듈)와 `plugins/withShareIntent.js`로 한다.
  - SEND(text/plain, image/*)와 PROCESS_TEXT를 받아 `/share` 화면으로 보낸다. 보낸 뒤에는 원래 앱으로 돌아간다.
  - 로컬 APK 빌드는 확인했다. 실기기 확인이 남았다.
- 로컬 알림이 있다. Android 13 이상은 권한을 요청한다.
- 끝났다는 기준: 에뮬레이터나 Android 폰에 설치해서 한 바퀴 돌리고 알림 예약까지 확인한다.

발표 때는 iPhone(TestFlight 설치본)으로 공유 데모를 보여 준다.

---

## 10. 리스크

| 리스크 | 대응 |
| --- | --- |
| TestFlight 베타 심사가 늦어짐 | 빌드를 먼저 올린다. 심사 전에는 팀원(내부 테스터)과 Android APK로 시작 |
| 발표장 같은 IP에서 익명 로그인이 몰림 | 익명 로그인은 IP당 150/h다. 청중이 몰리면 LLM 하루 상한($1)이 먼저 걸릴 수 있으니, 발표 날 관리자 웹 비용 화면을 본다. |
| 시뮬레이터와 실기기 차이(확장 메모리) | 실기기에서 확인. 이미지는 업로드 전에 긴 변 1600px로 줄인다. |
| 뜻 매칭 오판 | 애매하면 새 뜻. 잘못 쪼갠 것은 나중에 합칠 수 있다. |
| effort high라 분석이 느림 | 12/19 실측: medium보다 1건에 약 0.9초(11%) 느리고 출력 토큰은 16% 많다. 문제가 되면 medium으로(상수 한 줄) |
| Edge Function 한계 | 지금은 LLM 대기가 대부분이라 여유가 있다. 546이나 CPU 초과가 보이면 그 함수만 분리한다. |
| 무료 Supabase 프로젝트 일시정지 | 테스트를 한동안 쉰 뒤와 발표 전에 대시보드 확인 |
| 로컬에서는 백그라운드 분석이 끝까지 안 돎 | `analyzing`에서 멈추면 클라우드에서 확인 |
| 개발 빌드 프로비저닝 프로필 만료(7일) | 발표와 시연은 TestFlight 설치본으로 |
| 익명 계정이라 배포본 앱을 지우면 기록이 사라짐 | 팀원은 테스트 계정으로 로그인한다. 배포본은 그대로 |

---

## 부록. 확정된 결정

- 12/12, 2차 피드백
  - 2-4 '문질러 선택' 삭제
  - 7-4 삭제, 7-2 하나로
  - 채점 2단계
  - 상태 라벨 삭제
  - 9-4 뜻 추가
  - 온보딩 건너뛰기 허용
  - 확정 문구: 0-2 "앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요.", 8-1 "○○, 기억나시나요? 지금 복습하러 가기", 8-2 "연속 N일째! 오늘 안에 복습을 마무리해주세요"
- 12/13
  - 스키마 D1~D12 확정
  - 관리자 웹을 MVP 기간에 만들기
  - 캡차 대신 하루 LLM 예산 상한
  - 정식 로그인 없음(익명만)
  - 탭 3개(홈, 저장 목록, 설정). 검토는 홈 버튼으로
- 12/15: 본체 레포를 org `Pulse-PQRST/PQRST`로 이전, 관리자 웹 분리, 사용자 웹 배포 중단
- 12/17, questions.md 팀 검토와 4차 피드백. 열린 판단은 `docs/questions/feat-feedback-round4.md`
  - 검토 목록 언어별 분류. 홈 숫자와 배지는 전체
  - 학습 전 검토 안내(설정, 기본 켬)
  - 검토에서 뜻을 고치면 AI 팁은 버림. 팁은 편집에서 고칠 수 있음
  - 6-5 '오늘 푼 문제', 오늘 목표를 채워야 streak
  - 알림 권한 '설정 열기'
  - 직접 추가한 뜻도 AI 문제. 편집의 뜻 추가는 저장 때 반영
  - 온보딩에서 저장하는 법을 자동 저장 앞으로
  - zh는 한자로만 채점
  - 슬라이더 햅틱·눈금, 토글·슬라이더 납작하게
  - 알림 체계 개편(9·10번)
  - Android UI를 iOS와 같게, Android 공유 받기
  - 공유 확장 이름 PQRST. 온보딩 전 공유 문구 "초기 설정 필요. 앱을 한 번 열어 주세요."
  - 남은 문제가 없으면 '추가 학습하기'
  - 스크린샷 확대 통일
  - 익명 계정은 온보딩 끝에서 만들고 onboarding_step 지표 제거
  - 웹 대체 코드는 legacy로
  - 언어 자동 인식, 첫 글자 소문자
  - 퀴즈 빈칸 아래 번역
  - 뜻 삭제, 인식 영역 다시 지정, 실패 표시 강조, 이메일 연결(백업)
- 12/18: Streak 알림이 방해 금지에 걸리면 방해 금지 시작 30분 전에 한 번만. 기본 방해 금지 23:00이면 22:30에 한 번
- 12/18: 이메일 연결은 본인 확인 메일 없이 이메일·비밀번호로 한다. MVP이고 제한된 사람만 쓴다.
- 12/19: 온보딩 첫 화면에 '회원가입'을 넣는다(확인 메일 없음). 'ID', 'PW'라고 쓰고, 입력 검사는 이메일 형식만 본다.
- 12/22: 익명으로 시작해 나중에 가입하는 방식 대신, 온보딩 마지막에 회원가입을 한다. 테스트 배포에서는 '가입 없이 시작하기'를 끈다. 계정이 생기기 전의 온보딩 기록은 설치 id로 남긴다.
- 12/22: 뜻마다 새 문장을 5개 만들어 둔다. 외우는 동안에는 저장한 문장으로, 익숙해지면 새 문장으로 문제를 낸다.
- 12/22: 기본 덱을 넣는다. 언어 4개 × 레벨 4개 × 30개다. 온보딩의 언어별 레벨 화면에 '기본 덱 추가하기' 체크박스를 두고 기본으로 선택해 둔다. 뺀 사람은 홈과 저장 목록에서 추가할 수 있다.
- 12/23: 온보딩의 언어별 화면을 난이도 한 페이지와 관심사 한 페이지로 합친다. 기본 덱에 주제 5개(일상 회화, 여행, 업무·학업, 미디어, 시험)를 더하고, 여러 개 고르면 합쳐서 30개를 고르게 넣는다. '기본 덱 추가'는 언어마다 켜고 끈다. 설계는 `docs/onboarding-topics.md`에 있다.
- 12/26: 태그를 더한다. 기본 태그는 회화, 여행, 업무·학업, 콘텐츠·미디어, 뉴스·시사, 슬랭·줄임말이다. 덱에서 온 표현에는 '기본 덱' 태그가 붙는다. 시험은 범위가 넓어 태그로 두지 않고 온보딩과 기본 덱에서도 뺀다. 주제 없는 덱도 없애고, 주제를 고르지 않으면 4개를 섞는다. 덱 예문은 그대로 쓰고 요미가나, 번역의 굵은 표시, 표현별 태그를 더했다. 작문 문제는 상황만 남겼다.
- 12/26: 앱 색을 '먹 & 레몬'으로 정했다. 펜(먹색 `#1A1A1A`)은 내가 하는 일이라 공유한 문장의 밑줄, 버튼, 체크에 쓴다. 형광(레몬 `#FFE14A`)은 AI가 찾아 준 표현에만 칠하고 버튼이나 배지에는 쓰지 않는다. 복습하는 화면에서는 외울 표현만 보이게 형광만 남긴다. 다크 모드에서는 형광을 그대로 두고 펜만 밝게 바꾼다. 값은 `apps/mobile/src/components/palette.ts`, 그리는 곳은 `Marked.tsx`에 있다.
- 12/23: 학습 언어에 프랑스어를 추가한다.
- 계획과 달라진 구현: FSRS는 앱이 아니라 서버가 계산, `grade`가 작문 피드백도 같이, 공유 확장은 `expo-targets`, capture token은 App Group UserDefaults
- 지난 상세(피드백별 원인, 작업 기록)는 git 기록의 이전 `docs/plan.md`에 있다.
