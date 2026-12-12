# MVP 개발·배포 계획 (가칭 PQRST / jupjup)

- 작성: 2026-12-12 (토), 2차 피드백 반영본 · 12/13 백엔드 위치 결정(§3.3) 추가 · 마감: **2026-12-19 (토)**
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
| 관리자 메뉴·통계 항목 | ❓ 결정 필요 → `docs/questions.md` "관리자·통계" | — |

PR은 쌓인 순서대로: `feat/db-migration-v1` → `main`, `feat/capture-function` → `feat/db-migration-v1`, `feat/app-skeleton-ci` → `feat/capture-function`, `feat/analyze` → `feat/app-skeleton-ci`, `feat/F1-share` → `feat/analyze`, `feat/app-flows` → `feat/F1-share`. CI 파일은 `feat/app-skeleton-ci`부터 있어서 그 PR에서 처음 돈다.

**아직 확인 안 된 것 (12/13 "끝났다는 기준")**
- [ ] CI 첫 실행 통과 — 실제 Supabase(CLI 3.6.0) 위에서는 아직 한 번도 안 돌려봄
- [ ] 시뮬레이터에서 앱 실행 — `apps/mobile/README.md` 순서. 온보딩 첫 화면이 뜨면 익명 로그인 → profiles 트리거 → RLS 조회까지 동작 (설정 탭 "계정"에 익명 ID)
- [ ] 시뮬레이터 Safari·사진 앱에서 공유 확장 — `apps/mobile/README.md` "공유 확장" 절 (Linux에선 빌드만 확인됨)
- [ ] 시뮬레이터 한 바퀴 — 온보딩 → 공유 → 검토 저장 → 퀴즈 → 결과 → 알림 예약 (`apps/mobile/README.md` "한 바퀴 확인")
- [ ] CI `supabase` 잡 스모크 첫 통과 (같은 스크립트가 클라우드에선 12/13 PASS)
- [x] 클라우드 Supabase 프로젝트 — `ckddkgjnajlcccfidyok` (PQRST, 서울, Postgres 17, gmail 계정). 12/13 Supabase 커넥터로 마이그레이션 2개 적용(원격 기록 버전을 레포 파일명과 맞춤 → `db push`가 다시 안 돌림), 스키마 지문(컬럼·제약·인덱스·정책·함수 본문)이 로컬과 같음 확인. 익명 로그인 켬. 앱 `apps/mobile/.env`는 이 프로젝트를 가리킴(Docker 없는 Mac용)
- [x] Edge Function 4개 배포 (12/13, Mac CLI `--use-api`) — capture·analyze·confirm·grade 모두 ACTIVE, verify_jwt=false
- [x] 클라우드 스모크 `smoke-capture.sh` PASS (12/13) — 익명 가입 → 공유·앱 안 텍스트 → 다시 시도 → 직접 입력 저장 → 재저장 → today_quiz → /grade → 세션 완료(streak 1)
- [ ] **클라우드 `ANTHROPIC_API_KEY` 비밀값 없음** — 스모크 분석 2건이 `failed`(`llm_missing_api_key`). `supabase/functions/.env`는 로컬 `supabase functions serve` 전용이라 배포해도 안 올라감 → 클라우드 함수는 프로젝트 Secrets만 읽음. 넣는 법(둘 중 하나, 재배포 불필요):
  - `supabase secrets set --env-file supabase/functions/.env --project-ref ckddkgjnajlcccfidyok`
  - 대시보드 → Edge Functions → Secrets → `ANTHROPIC_API_KEY` 추가
  - 넣은 뒤: 검토 탭에서 실패 항목 "다시 시도", 또는 `SMOKE_EXPECT_LLM=1`로 스모크
- [ ] GitHub 저장소 변수 `SUPABASE_PROJECT_REF=ckddkgjnajlcccfidyok`·`SUPABASE_PUBLISHABLE_KEY`, 비밀 `SUPABASE_ACCESS_TOKEN`·`SUPABASE_DB_PASSWORD` (넣기 전까지 deploy 잡은 건너뜀)
- [ ] 실제 Haiku로 추출 품질 확인 — 키 넣고 `SMOKE_EXPECT_LLM=1 ./supabase/scripts/smoke-capture.sh`, 평가 문장 30개(H2)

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

## 1. 일정 (구현은 현우 Mac에서 Claude Code로 순차 진행)

| 날짜 | 구현 (현우) | 팀원 | 끝났다는 기준 |
| --- | --- | --- | --- |
| 12/13 (일) ✅ 코드 | 레포·Supabase·Expo 뼈대, **DB 마이그레이션 v1** `(high)`, `/capture` | §4 ⚠️·§8 미결 확정 | 시뮬레이터에서 앱 실행, CI 통과 |
| 12/14 (월) ✅ 코드 (12/13) | iOS 공유 확장(F1) `(high)` + `analyze` `(high)` | 추출 평가 문장 30개 준비 | Safari 공유 → 서버 분석 → 원래 앱 복귀 |
| 12/15 (화) ✅ 코드 (12/13) | F5 검토 탭, 뜻 매칭 `(high)`, F7 재저장 | 평가 문장으로 추출 품질 확인 | 공유 → 검토 → 저장 |
| 12/16 (수) ✅ 코드 (12/13) | F6 퀴즈, 채점·FSRS `(high)` | 퀴즈 문구·알림 문구 확정 | 저장 → 퀴즈 → 복습 주기 반영 |
| 12/17 (목) ✅ 코드 (12/13) | F8 알림, F9 목록·설정, F2 스크린샷, 앱 안 사진 추가, F0 · **기능 동결** | 시뮬레이터 QA (Mac 팀원) | Must 전부 동작 |
| 12/18 (금) | 버그 수정, **실제 iPhone 설치 확인** | QA·버그 리포트 | 실기기에서 한 바퀴 |
| 12/19 (토) | 마무리, Notion 기록 | 발표 준비 | 제출 |

**12/13 메모:** 12/14~12/17 코드는 미리 끝냄. 각 날짜의 "끝났다는 기준"(시뮬레이터 흐름)은 아직 — §0 "아직 확인 안 된 것" 참고. 남은 날은 시뮬레이터 확인·버그 수정·추출 품질(H2)에 쓴다.

**Claude Code effort:** 기본 medium(Opus 5.5). `(high)` 표시 작업은 세션 시작 전에 high로 올린다 — 되돌리기 어렵거나 디버깅이 긴 작업(마이그레이션·RLS, 공유 확장, `analyze`·뜻 매칭 프롬프트, 채점·FSRS).

**늦어지면 빼는 순서:** F3 JSON 가져오기 → F4 즉석 질문 → 앱 안 사진 추가 → F2 스크린샷. F1 → F5 → F6 → F7 → F8은 끝까지 지켜요.

---

## 2. 범위 (2차 결정 반영)

| 우선 | 흐름 | MVP 버전 |
| --- | --- | --- |
| Must | F1 텍스트 공유 | 300자 초과 시 시트에서 직접 줄이기(1-3b) 유지 → "보냈어요" 자동 닫힘. 1-3(텍스트 선택 단계)은 삭제 |
| Must | F2 스크린샷 공유 | **2-4 '문질러 선택' 삭제.** 스크린샷 → (선택) OS 크롭·마크업(2-2) → 공유 → 바로 전송. 서버가 마크업 영역, 없으면 가장 큰 텍스트 덩어리 기준으로 추출 |
| Must | 앱 안에서 추가 | **포함(석·현 합의).** 홈 검색창과 F4 질문 채팅창에 사진 추가 버튼. 같은 분석 API에 `source=in_app` |
| Must | F5 검토 탭 | 상태(분석 중·완료·실패·중복), 실패 버튼은 "다시 시도". 원문에서 쓰인 뜻만 기본 체크. 쉬운 단어는 접어두고 펼치기 |
| Must | F6 오늘의 퀴즈 | 채점 **정답/오답 2단계**('거의 정답' 없음, 악센트·띄어쓰기 차이는 정답 처리 + 올바른 표기 표시). 작문은 스피너 → 결과 아이콘, 버튼은 '다음'만. 결과 화면에 "오늘 본 표현 N개 · 만든 문장 N개" |
| Must | F7 재저장 | 7-4 분기 삭제 → 7-2 하나로. 문구 "이미 저장된 표현이에요.", 보조 문구 삭제, 지난 문맥 보기 유지, 버튼 **'확인'**. 새 뜻이면 "새 뜻이 추가됐어요" 한 줄. 출처 추가·Again은 서버가 자동 처리 |
| Must | F8 복습 알림 | 온보딩에서 '건너뛰기' 허용 → 기본값(최근 학습 시간 + 21시 재촉) 자동. 밤 23~8시 고정 무음. '알림 받지 않을 시간' 설정은 없음 |
| Must | F9 저장 목록·설정 | 상태 라벨 삭제, "다시 찾아봄" → "N번 저장함", **9-4에서 뜻 수동 추가 가능**, 설정에서 레벨 변경, 설정값은 화살표 왼쪽 우측정렬 |
| Must | F0 온보딩 | 이전은 좌상단 뒤로가기, 선택 전 '다음' 비활성. 0-2 서브텍스트에 "앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요." |
| Should | F4 앱 내 즉석 질문 | 자유 입력만(예문 뽑기·단어장 칩 없음). 답변에서 그 표현이 쓰인 문장을 예문으로 저장. 난이도 표기 유지 |
| Should | 분석 완료 서버 푸시 | 자동 저장 끔일 때 "(단어) 외 N개" 형식. **Android만** (iOS 무료 계정은 원격 푸시 불가) |
| Should | F3 LLM 연동 | JSON 붙여넣기/공유로 가져오기 (플러그인·MCP 제외) |
| MVP 이후 | 웹 버전 · 관리자 페이지 | Next.js on Vercel, 화면만 (§3.3). MVP 기간 통계는 DB view + Supabase 대시보드. 관리자 메뉴·통계 항목은 `docs/questions.md` "관리자·통계"에서 결정 |
| 제외 | 오늘의 추천 탭, 홈 위젯, Voice to text, 새 콘텐츠 추천, MCP 연동, 햄버거 메뉴 | |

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
           [analyze] Claude Haiku 5.5 (high, 1회)
             입력: 원문/이미지 + 사용자 레벨 + 같은 표현의 기존 뜻 목록
             출력: 후보 표현, 뜻(기존 뜻 ID 또는 새 뜻), 난이도, 예문, 빈칸 정답 후보
                     │
       중복 뜻 → F7(Again) · 자동 저장 켬 → 저장 · 끔 → 검토 탭 + 푸시
                     ▼
           [Postgres + RLS]  ← 앱(Expo Router, supabase-js, ts-fsrs)
                             ← (MVP 이후) 웹·관리자(Next.js on Vercel) — 같은 API·DB view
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

**문제 출제 시점** (은석 1차 댓글의 a~e 유형): 플래시카드·저장 문맥 빈칸·저장 문맥 작문(a, b, d)은 저장된 데이터로 바로 만들고, AI 예문 빈칸·작문(c, e)은 **저장할 때 `analyze`가 첫 문제를 같이 만들고, 그 문제를 풀고 나면 다음 문제를 백그라운드로 미리 생성**(1안). 자정 일괄 생성(2안)은 몰림, 퀴즈 시작 시 생성(3안)은 대기 시간 문제가 있어서요.

### 3.3 백엔드 위치 결정 (12/13, 개발자 피드백 검토)

피드백 "React Native를 공유 창구·껍질로 두고, 내부는 Vercel + Next.js 웹으로"를 **무료 플랜 기준, 이후 기능 추가까지 고려해서** 검토한 결과예요. 코드를 다시 짜는 비용은 판단에서 뺐어요(구현은 AI가 맡음).

| 부분 | 위치 | 이유 |
| --- | --- | --- |
| 사용자 요청 함수 (`capture`·`analyze`·`confirm`·`grade`, 이후 F3·F4·외부 LLM·MCP 연동·예약 작업) | **Supabase Edge Functions 유지** | "짧은 요청 + LLM 응답 대기 + DB 쓰기" 형태라 한계(CPU 2초·메모리 256MB·무료 150초)에 안 닿음. LLM 대기는 비동기 I/O라 CPU 시간에 안 들어감. DB·Auth·Storage와 한곳에서 관리. 무료 플랜에 상업 이용 제한 없음, 월 50만 호출 |
| 앱 화면 | **Expo(React Native) 유지** | 공유 확장·로컬 알림이 네이티브 기능. WebView 껍질로 가면 세션 공유·브리지 작업이 새로 생김 |
| 웹 버전 · 관리자 페이지 (MVP 이후) | **Next.js on Vercel, 화면만** | 같은 Edge Function API와 DB view를 읽음. 백엔드를 두 곳으로 나누지 않음. 외부 iPhone 설치 불가(§7) 문제도 웹으로 검토·퀴즈를 열어 보완 가능. Vercel Hobby는 비상업 개인 용도만 → 유료화하면 Pro |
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
| Mac 팀원 | 시뮬레이터 QA(`main` 받아서 `run:ios`), 화면·문구 검토, 12/18 실기기 확인 |
| Windows 팀원 | Haiku 추출 평가 세트(H2): 실제로 저장하고 싶었던 문장 30개 + 기대 결과 → 결과 비교. Supabase 대시보드로 데이터 확인, 알림·퀴즈 문구 |

---

## 6. 레포·백엔드 배포

```
PQRST/
├─ apps/mobile/          # Expo Router 앱 + 공유 시트 타깃
├─ apps/web/             # (MVP 이후) Next.js 웹·관리자 — Vercel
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
  - → **12/18 QA 때 한 번은 실제 iPhone에 설치해서 확인** (그때만 iPhone 개발자 모드 1회 켜기 + Xcode 무료 Personal Team 서명)

### 실기기 설치 (데모·최종 확인용)
- Personal Team은 사람마다 분리돼 있어서 두 Mac이 같은 번들 ID·App Group을 쓸 수 없어요 → `app.config.ts`에서 `APP_VARIANT`로 개발자별 접미사 (예: `com.pqrst.app.hyeonu`).
- 설치 후 7일 지나면 다시 설치. 12/19 발표 직전에 재설치.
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
| 0-4 | 미선택 시 회색 '건너뛰기' → 기본값 자동 적용. 시간 추가 팝업·'받지 않을 시간' 없음 |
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

### 아직 안 정해진 것 → `docs/questions.md`로 옮겨 관리 (구현은 기본값으로 진행)
| 화면 | 쟁점 | 제 의견 |
| --- | --- | --- |
| 0-2 | 현우 댓글 "서브 텍스트 바꿔야 할듯" | 위 확정 문구로 해결된 것으로 보여요 — 맞는지 확인만 |
| 0-3·0-4 | 설명 한 줄(현우) vs 두 줄(용성) | 원칙 2·4상 아무거나 괜찮아요. 기본 컴포넌트에 맞는 쪽(한 줄 + 서브텍스트)으로 |
| 8-1·8-2 | 알림 문구 (말투 미정) | 8-1에 용성안 "○○, 기억나시나요?" 넛지 채택 추천, 8-2는 현우안 "연속 N일째! 오늘 안에 복습을 마무리해주세요" |
| 6 | 답 원문 저장 | ✅ 12/13 확정: MVP 기간 한정 저장 (schema.md D9) |

---

## 9. 가설 지표 (`events`)

| 가설 | 지표 | 이벤트 |
| --- | --- | --- |
| H1 | 공유 → 전송 완료율, 300자 초과 후 이탈률, 전송 후 앱을 열지 않은 비율 | `share_opened`, `share_over_limit`, `share_sent`, `share_cancelled`, `app_opened{from: notification·share·direct}` |
| H2 | 수정 없이 확정한 비율, 직접 입력·뜻 추가 비율 | `review_confirmed{edited, manual_added}` |
| H3 | 사용자당 JSON 가져오기 수 | `llm_import` |
| H4 | D1·D3·D7 퀴즈 완료율, 재저장 비율 추이 | `quiz_completed`, `resave_detected` |

**보는 방법 (12/13 결정):** 지표는 DB view(또는 RPC)로 만들어서 MVP 기간엔 Supabase 대시보드에서 보고, 관리자 페이지(§3.3, MVP 이후)도 같은 view를 읽는다. **관리자 메뉴와 위 표 외에 더 모을 통계는 아직 미정** → `docs/questions.md` "관리자·통계". 새 이벤트를 추가하면 데이터 수집이 바뀌므로 판단 원칙 4에 따라 신중하게 정한다.

---

## 10. 리스크

| 리스크 | 대응 |
| --- | --- |
| iOS 외부 배포 불가 | 팀원 iPhone 기록으로 검증, 필요 시 Android APK 또는 웹 버전(공유 제외) 추가 (§7, §3.3) |
| 시뮬레이터와 실기기 차이(확장 메모리) | 12/18 실기기 확인, 이미지는 업로드 전 축소 |
| 공유 시트 라이브러리 SDK 호환 | 스파이크에서 판단, SDK 57 고정 또는 앱 열기 방식으로 후퇴 |
| 뜻 매칭 오판 | "애매하면 새 뜻" 규칙. 잘못 쪼갠 건 나중에 합칠 수 있음 |
| 스크린샷에서 엉뚱한 영역 추출 | 마크업 우선 → 가장 큰 텍스트 덩어리. 실패 시 검토 탭에서 직접 입력 |
| 7일에 범위 과다 | Must 먼저, 12/17 기능 동결 |
| Edge Function 한계 (CPU 2초·메모리 256MB·무료 150초) | 현재 함수는 LLM 대기 위주라 여유. 로그에 546·CPU 초과가 보이면 그 함수만 분리 (§3.3) |
| Supabase 무료 프로젝트가 오래 안 쓰면 일시정지될 수 있음 | 테스트 공백기 뒤·12/19 발표 전 대시보드에서 상태 확인 |
| 로컬에선 백그라운드 분석이 끝까지 안 돌 수 있음 (CLI가 응답 뒤 인스턴스 종료) | 로컬에서 `analyzing`에 멈춰도 클라우드에서 한 번 더 확인 |

## 11. 오늘 밤 / 내일 아침 할 일
- [ ] Mac 2명: Xcode + iOS 시뮬레이터 설치 확인
- [ ] Windows 1명: 담당 트랙 확정 (백엔드·프롬프트 추천)
- [x] §4 ⚠️ 항목과 "답 원문 저장" 확정
- [ ] §8 미결 4건 정리
- [x] GitHub 레포 (`HYE0NU/PQRST`)
- [x] Supabase 클라우드 프로젝트 생성 (`ckddkgjnajlcccfidyok`) · [ ] GitHub Actions 변수·비밀 (§0)
- [x] Anthropic API 키 — 로컬 `supabase/functions/.env` · [ ] 클라우드 Secrets (§0)
- [x] 백엔드 위치 결정 (§3.3)
- [ ] 관리자 메뉴·통계 항목 결정 (`docs/questions.md` "관리자·통계")
