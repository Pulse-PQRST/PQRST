# 데이터 스키마 (권장안 v1)

- 상태: **12/13 팀 확인 완료 → 마이그레이션 v1로 확정** (D3·D8·D9 팀 의견 반영)
- 구현: `supabase/migrations/20261213011500_schema_v1.sql` (§6 구현 메모)
- 원칙: 화면·문구는 쉽게 바꾸고, **무엇을 저장할지만 신중하게** (2차 피드백 판단 원칙 4)
- 정본: 이 파일. 실제 정의는 `supabase/migrations/`가 따르고, 바뀌면 이 파일도 같은 PR에서 고쳐요.

---

## 1. 핵심 결정 (요약)

| # | 결정 | 이유 |
| --- | --- | --- |
| D1 | **표현 → 뜻 → 문맥** 3단 구조 | 같은 표현의 다른 뜻(7-4 삭제 후에도 "새 뜻이 추가됐어요"), 9-4 뜻 수동 추가, "N번 저장함"을 모두 한 구조로 처리 |
| D2 | **복습 카드는 뜻마다 1장** | 새 뜻은 새 카드, 같은 뜻을 다시 저장하면 그 카드만 Again. 문제 유형(a~e)은 카드 숙련도에 따라 출제 시점에 고름. **퀴즈 화면에 어느 뜻을 묻는지 힌트(뜻 또는 문맥) 표시** (팀 확인) |
| D3 | 표현은 `(user_id, lang, norm_key)`로 유일 | 학습 언어를 바꿔도 섞이지 않게. `norm_key` = 소문자 + 공백 정리. **악센트는 지우지 않음**(papa ≠ papá). 저장은 악센트 유지, **채점은 악센트 무시 + 올바른 표기 표시** (팀 확인, plan.md F6) |
| D4 | "N번 저장함" = 표현에 달린 `contexts`를 **캡처 단위로 묶은 수** — `count(distinct coalesce(capture_id, id))` (12/13 #23: 한 캡처에서 뜻 여러 개를 저장하면 문맥 행이 뜻마다 생겨서) | 따로 세지 않음 → 숫자가 어긋날 일 없음 |
| D5 | 상태 라벨 컬럼 없음 | MVP에서 라벨 삭제. 필요하면 `cards.state`로 계산 |
| D6 | 알림 설정은 `profiles.notification_settings` JSON 한 칸 | 2차 결정. 구조가 바뀌어도 마이그레이션 불필요 |
| D7 | 분류값은 Postgres enum 대신 **text + CHECK** | enum은 값 추가·삭제가 번거로움. CHECK는 마이그레이션 한 줄로 바뀜 |
| D8 | AI 원본 출력(`captures.llm_output`)과 프롬프트 버전 저장 | **MVP 기간 한정**(팀 확인: 디버그·프롬프트 개선용). nullable이라 정식 서비스 전에 저장을 꺼도 마이그레이션 불필요 |
| D9 | **답 원문은 `review_logs.answer_text`에 저장** (아래 §4) | **MVP 기간 한정**(팀 확인: 테스트·통계용). 분석은 필요할 때 SQL로 확인, LLM 재분석은 하지 않음. 정식 서비스 전에 재검토 |
| D10 | 화면에 보이는 모든 문제는 `quiz_items` 한 행 | 플래시카드든 AI 예문이든 기록 형식이 같아져서 퀴즈 로직에 예외가 없음 |

---

## 2. 테이블

### profiles
| 컬럼 | 타입 | 비고 |
| --- | --- | --- |
| id | uuid PK | = auth.users.id (익명 로그인 포함) |
| native_lang | text | 기본 'ko' |
| target_lang | text | 'en', 'es' … |
| level | text | CEFR 'A1'~'C2'. 설정에서 변경 가능. "모르겠어요" → 'A1' |
| auto_save | bool | 기본 false |
| notification_settings | jsonb | 아래 예시 |
| timezone | text | 기본 'Asia/Seoul' |
| streak_days / last_study_date / freeze_available | int / date / int | 퀴즈 완료 시 갱신하는 캐시값 |
| onboarded_at, created_at | timestamptz | |

```json
{ "enabled": true, "skipped": false, "study_time": null, "nudge_time": "21:00", "quiet": ["23:00", "08:00"] }
```
`study_time`이 null이면 최근 학습 시간을 앱이 계산(건너뛰기 기본값). `quiet`은 MVP에선 고정값.

### capture_tokens — 공유 확장 전용 인증
`id, user_id, token_hash (unique), label, created_at, last_used_at, revoked_at`
토큰 원문은 기기(App Group 키체인)에만, DB엔 SHA-256 해시만.

### captures — 입력 1건
| 컬럼 | 비고 |
| --- | --- |
| id, user_id, lang | |
| source | `share_text` · `share_image` · `in_app_text` · `in_app_image` · `ask` · `llm_import` |
| raw_text | text 입력일 때. `share_text`·`in_app_text`는 300자 이하 CHECK |
| image_path | Storage `captures/{user_id}/{id}.jpg` (비공개) |
| source_app | 공유한 앱 (알 수 있을 때만) |
| status | `analyzing` · `done` · `failed` · `duplicate`(후보 전부가 이미 저장된 뜻) |
| error | 실패 사유 |
| model, prompt_version, llm_output jsonb | D8 |
| created_at, analyzed_at, reviewed_at, dismissed_at | 검토 탭 상태 계산용 |

### candidates — AI가 제안한 표현 (검토 탭 데이터)
| 컬럼 | 비고 |
| --- | --- |
| id, capture_id, user_id, position | |
| expression, base_form, norm_key, pos, cefr_level, article | article: 성이 있는 언어의 명사만 ("el") |
| recommended, is_easy | 추천 여부 / 쉬운 단어(기본 접힘) |
| senses jsonb | `[{meaning, in_context, matched_sense_id}]` — `in_context`만 기본 체크, `matched_sense_id`가 있으면 기존 뜻(재저장) |
| context_sentence | 원문에서 표현이 쓰인 문장 (F4는 답변 속 문장) |
| quiz_seed jsonb | AI 예문·빈칸 정답 후보 (저장 시 `quiz_items`로 옮김) — **12/13 #28부터 안 채움**(AI 문제는 저장 뒤 생성), 다음 정리 때 삭제 |
| origin | `ai` · `manual`(5-4 직접 입력) |
| state | `pending` · `saved` · `discarded` |
| edited | 사용자가 고쳤는지 (H2 지표) |

### expressions
`id, user_id, lang, text, base_form, norm_key, created_at, updated_at, deleted_at`
- 부분 유일 인덱스: `unique (user_id, lang, norm_key) where deleted_at is null`

### senses
`id, expression_id, user_id, meaning, pos, cefr_level, article, created_by ('ai'|'user'), created_at, updated_at, deleted_at`

### contexts — 저장할 때마다 1행
`id, sense_id, expression_id, user_id, sentence, source, capture_id, source_app, saved_at`
- 같은 뜻을 다시 저장 = 새 context 1행 + 그 카드 Again
- 9-3 "N번 저장함" = `count(*) where expression_id = ?`

### cards — 뜻마다 1장 (ts-fsrs 상태)
`id, sense_id (unique), user_id, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review, created_at`
- 인덱스 `(user_id, due)` — 오늘의 퀴즈 조회

### quiz_items — 출제되는 문제
| 컬럼 | 비고 |
| --- | --- |
| id, sense_id, user_id | |
| type | `flashcard` · `cloze_saved` · `cloze_ai` · `compose_saved` · `compose_ai` (은석 1차 댓글 a~e) |
| context_id | 저장 문맥 기반(b, d)일 때 |
| prompt jsonb | 문장, 빈칸 위치, 힌트 |
| accepted_answers text[] | 규칙 채점용 정답 후보 |
| model_answer | 작문 모범 답안 |
| status | `ready` · `used` · `retired` |
| created_at, used_at | |
- a·b·d는 저장 시점에 바로 생성(AI 호출 없음), c·e는 ~~`analyze`가 첫 문제를 같이 만들고~~ **저장 직후 백그라운드에서 첫 문제를 만들고(12/13 #28)** 사용 후 다음 문제를 백그라운드 생성.

### quiz_sessions
`id, user_id, local_date, started_at, completed_at, seen_count, composed_count, correct_count`
- 6-5 "오늘 본 표현 N개 · 만든 문장 N개", streak·freeze 계산

### review_logs — 문제 하나 풀 때마다 1행
| 컬럼 | 비고 |
| --- | --- |
| id, user_id, card_id, quiz_item_id, session_id | |
| rating | FSRS 1~4 (정답 Good=3, 오답 Again=1, 플래시카드는 자가 평가) |
| is_correct | 플래시카드는 null |
| judged_by | `rule` · `llm` · `self` · `resave` |
| judge_status | `pending`('확인 중') · `done` |
| answer_text | 빈칸·작문만, 최대 500자. 플래시카드는 null |
| feedback jsonb | 작문 AI 피드백 |
| fsrs_log jsonb | ts-fsrs ReviewLog(이전 상태) — 되돌리기·재계산용 |
| latency_ms, created_at | |

### events — 가설 지표
`id bigint identity, user_id, name, props jsonb, client_ts, created_at` · 인덱스 `(name, created_at)`
이벤트 목록은 plan.md §9. 외부 분석 도구 없이 Supabase SQL로 확인.

---

## 3. 흐름별로 어떤 행이 생기나

| 상황 | 생기는 행 |
| --- | --- |
| 공유 1번 | captures 1 → (분석 후) candidates N |
| 검토에서 새 표현 확정 | expressions 1, senses k, contexts k, cards k, quiz_items(a·b·d + c·e 첫 문제) |
| 같은 표현·새 뜻 | senses +1, contexts +1, cards +1 → 7-2 "새 뜻이 추가됐어요" |
| 같은 표현·같은 뜻 (재저장) | contexts +1, 해당 cards Again, review_logs 1 (`judged_by='resave'`) → 7-2 "이미 저장된 표현이에요." |
| 퀴즈 한 문제 | review_logs 1, cards 갱신, quiz_items.status |

재저장으로 생긴 Again은 `judged_by='resave'`로 남겨서 퀴즈 기록과 구분해요.

### 뜻 매칭 (같은 뜻인지 판단) — Haiku 1회 유지 방법
1. 분석 전에 입력 문장의 1~4단어 묶음과 겹치는 기존 `norm_key`를 조회해서, 그 표현들의 뜻 목록을 프롬프트에 같이 넣음
2. Haiku가 후보마다 `matched_sense_id`(같은 뜻) 또는 null(새 뜻)을 돌려줌. **애매하면 새 뜻**
3. 활용형 때문에 1번에서 못 찾았는데 추출 후 `norm_key`가 기존과 겹치면, 그 후보만 가벼운 추가 호출(low)로 매칭

---

## 4. 답 원문 저장 — 여러 번 풀면 여러 번 저장되나?

**네, 푼 횟수만큼 저장돼요. 다만 새 테이블이나 새 행이 생기는 게 아니라, 어차피 생기는 `review_logs` 행의 칸 하나예요.**
- `review_logs`는 FSRS 이력(되돌리기, 나중에 파라미터 최적화, H4 지표) 때문에 원문을 안 넣어도 문제마다 1행씩 쌓여요.
- 용량: 하루 10문제 × 평균 60자 ≈ 사용자당 월 20KB 수준이라 무시할 만해요.
- 같은 문제를 여러 번 푼 답은 오히려 쓸모가 있어요(같은 빈칸을 처음엔 틀리고 나중엔 맞혔는지).

그래도 줄이고 싶다면 이렇게 조정할 수 있어요 (권장 순):
1. **기본 권장:** 빈칸·작문만 저장, 플래시카드는 null, 최대 500자
2. 정답이면서 정답 후보와 정확히 같은 답은 저장하지 않음(null) → 틀렸거나 애매한 답만 남음
3. 90일 지난 답은 null로 지우는 정리 작업 추가 (MVP 이후)

→ MVP는 1번으로 구현하고, 2번은 검토 항목으로 남겨둬요 (`docs/questions.md`).

---

## 5. 보안·운영

- **RLS**: 모든 테이블에 `user_id` 컬럼을 두고 `user_id = auth.uid()`만 읽기·쓰기. 하위 테이블도 조인 없이 정책 한 줄로.
- Edge Functions는 service role로 쓰기. `/capture`는 capture token 해시로 사용자 확인.
- Storage `captures` 버킷 비공개, 경로 첫 폴더 = user_id 정책.
- 삭제는 soft delete(`deleted_at`). 퀴즈 조회에서 제외.
- 자주 쓰는 쓰기 묶음은 RPC로: `confirm_candidates(capture_id, selections)`, `submit_review(...)`, `complete_quiz_session(...)` — 앱에서 여러 테이블을 따로 쓰다 중간에 끊기는 일 방지.

---

## 6. 구현 메모 (마이그레이션 v1)

위 설계를 SQL로 옮기면서 정한 세부 사항이에요. 바꾸려면 새 마이그레이션 + 이 절 수정.

- **norm_key는 DB가 계산**(generated column): `normalize_expression(coalesce(base_form, text))` = NFC 정규화 → 소문자 → 앞뒤 공백 제거 → 연속 공백 1칸. 악센트 유지(D3). 앱·Edge Function이 n-gram 조회할 때도 같은 규칙(TS: `s.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ')`). candidates도 같은 방식(`coalesce(base_form, expression)`).
- **복합 FK로 사용자 섞임 방지**: 하위 테이블은 `(부모 id, user_id)`로 부모를 참조 → 다른 사용자의 표현·뜻·카드에 행을 달 수 없음. contexts는 `(sense_id, expression_id, user_id)` 하나로 "뜻과 표현이 서로 맞는지"까지 보장.
- **삭제 동작**: auth.users 삭제 → 모든 행 cascade. 표현·뜻은 soft delete가 기본이고, hard delete하면 아래로 cascade. capture를 지우면 candidates는 같이 지워지고 contexts.capture_id만 null. quiz_items·sessions를 지우면 review_logs의 해당 칸만 null.
- **cards.state는 smallint 0~3**(ts-fsrs `State` 숫자 그대로: 0 New · 1 Learning · 2 Review · 3 Relearning). D7(text+CHECK)의 예외 — 변환 실수를 줄이려고.
- **profiles 행은 가입 트리거가 생성**(`on_auth_user_created`, 익명 포함). 앱은 select·update만 가능.
- **capture token**: `rpc('create_capture_token', {p_label})`가 원문 토큰(`pqc_…`)을 한 번만 돌려주고 DB엔 `sha256` hex만 저장. `/capture`는 헤더 토큰을 같은 방식으로 해시해서 `revoked_at is null`인 행을 찾고 `last_used_at`을 갱신.
- **권한**: anon은 아무것도 못 함. authenticated는 자기 행 CRUD(RLS `user_id = auth.uid()`), events는 insert·select만. service_role(Edge Functions)은 RLS 우회.
- **Storage**: `captures` 버킷 비공개, 10MB, jpeg·png·heic·webp. 객체 경로 `{user_id}/{capture_id}.jpg`(버킷 이름이 앞에 붙어 schema §2의 `captures/{user_id}/{id}.jpg`가 됨).
- **RPC는 `20261213120000_rpc_v1.sql`** (§5의 묶음을 구현하면서 이름·나눔이 바뀜)
  - `apply_confirm(user, payload)` — §5 `confirm_candidates`. 새 표현·새 뜻·재저장(문맥 +1, Again)·문제 생성·후보 상태·이벤트를 한 번에. **service_role 전용** — 앱은 `/confirm` 함수, 자동 저장·중복은 `analyze`가 부름
  - `apply_review(user, payload)` — §5 `submit_review`. 카드 갱신·review_logs·문제 사용 처리·세션 집계. **service_role 전용** — 앱은 `/grade` 함수
  - `today_quiz(limit)` — due 카드마다 문제 1개. 유형은 `quiz_type_rank(카드 상태, reps, 유형)`: New→플래시카드, Learning→빈칸, Review→빈칸·작문 번갈아
  - `complete_quiz_session(session)` — 완료 시각, streak(같은 날 그대로·어제 했으면 +1·아니면 1), `quiz_completed` 이벤트
  - `add_sense(expression, meaning)` — 9-4 뜻 직접 추가 (뜻 + 카드 + 플래시카드)
- **FSRS 계산은 Edge Function**(ts-fsrs 5.4, `_shared/fsrs.ts`)이 하고 RPC는 받은 카드 상태를 그대로 쓴다. AI 문제(`cloze_ai`·`compose_ai`)는 한 번 쓰면 `used`, 나머지 유형은 다시 쓴다.


## 7. 마이그레이션 v2 (12/13, `20261213160000_v2_settings_llm_admin.sql`)

plan.md §12-C·D·I-② · §13.3 · §12-A #23 ②. 테스트 `supabase/tests/db/v2.sql`.

| 바뀐 것 | 내용 |
| --- | --- |
| **user_languages** (새) | `(user_id, lang)` PK. `level`·`level_auto`(적응형)·`level_changed_at`·`position`(언어 칩 순서). RLS 본인 행만. 기존 사용자는 `profiles(target_lang, level)`에서 1행 |
| profiles | `quiz_size`(5~30, 5 단위, 기본 20)·`hide_easy`(기본 true) 추가 — 기기 저장에서 옮김. `level`은 v2부터 안 씀(analyze는 `user_languages` 먼저, 없으면 이 값) |
| 전환기 트리거 `profiles_sync_user_language` | 순서 4 화면 전까지 앱이 `profiles.level`·`target_lang`에 쓰는 걸 지금 언어의 `user_languages` 행에 반영(레벨 수동 변경 → 자동 맞추기 끔). 언어 전환은 행이 없을 때만 만듦 |
| notification_settings (D6) | `{enabled, skipped, auto_time, times[], nudge_time, quiet: null|[시작,끝], study_time}`. 직접 고른 `study_time`은 `times`로 옮기고 자동은 끔. 예전 기본 `quiet ["23:00","08:00"]`은 null로. `study_time`은 지금 앱이 읽어서 남김(순서 4 뒤 삭제) |
| **llm_calls·llm_prices·app_settings** (새) | LLM 호출마다 토큰·비용 1행, 가격표(Haiku 5.5 시드), 관리자 설정(`llm_daily_budget_usd` 1.0, `usd_krw`, `adaptive_level` 수치). RLS + anon·authenticated 권한 없음 → service_role만 |
| cards·review_logs | authenticated·anon의 insert·update·delete 회수 — FSRS는 서버만. 앱은 읽기만 |
| add_sense | security definer + `auth.uid()` 소유 확인 (위 회수 뒤에도 9-4 뜻 추가가 카드를 만들 수 있게) |
| **admin 스키마** (새) | 관리자 웹 집계 view 자리. usage·select는 service_role만. 로컬 `config.jsonc` `api.schemas`에 추가, **클라우드는 대시보드 Exposed schemas에 따로 추가** |
| apply_confirm (#23 ②) | `senses[].in_context`(없으면 true). false면 `contexts.sentence = null`, 그 뜻의 `uses_context` 문제는 안 만듦. 문맥 행은 남김(출처·`capture_id` → D4로 세도 1번). 기존 데이터도 같은 기준으로 정리(문장 null, 그 문맥 문제 삭제, 플래시카드 힌트 제거) |
| **evaluate_level(user, lang)** (새) | 적응형 레벨 — `level_auto` 언어만. 최근 채점(rule·llm) 30개 정답률·현재 레벨 이상 카드 정답률·쉬운 단어 펼쳐 저장한 비율로 한 단계 올림·내림(A1~B2), 쿨다운 7일 + 새 채점 20개. 바뀌면 `level_changed` 이벤트. service_role만 — `/grade` 세션 완료에서 호출은 plan §12 순서 7 |


## 8. 마이그레이션 v3 (12/13, `20261213180000_v3_lang_fk.sql`)

plan.md §14 (5차 결정). 테스트 `supabase/tests/db/v3.sql` (37개) — 이전 테스트(`schema_v1`·`rpc_v1`·`v2`)도 v3 쓰기 규칙에 맞춰 학습 데이터는 service_role로 만들도록 고침.

| 바뀐 것 | 내용 |
| --- | --- |
| **FK 한 칸으로** (§14.4) | `candidates.capture_id`, `senses.expression_id`, `contexts.sense_id`·`capture_id`, `cards.sense_id`, `quiz_items.sense_id`·`context_id`, `review_logs.card_id`·`quiz_item_id`·`session_id`. cascade·set null 동작은 v1 그대로. FK 대상용 `unique (id, user_id)`·`unique (id, expression_id, user_id)` 삭제. §6 "복합 FK로 사용자 섞임 방지"는 이제 아래 쓰기 규칙 + RPC 소유 확인 + 테스트가 맡음 |
| contexts | `expression_id` **삭제**(뜻을 거쳐 찾음 — D4 'N번 저장함'은 `senses → contexts`로 셈), `translation`(문장 번역), `is_truncated`(잘린 문장 → 저장 문맥 문제 b·d 안 만듦) |
| senses | `article` → **`grammar jsonb`**(기존 값은 `{"article": …}`), `reading`(ja 히라가나 · zh 성조 병음, 뜻마다), `tip` |
| expressions · candidates | `kind` (`word`·`phrase`·`idiom`) |
| candidates | `context_translation`·`context_truncated` 추가, `article`·`cefr_level` 삭제 → `senses` jsonb 안으로: `[{meaning, reading, cefr, grammar, tip, in_context, matched_sense_id}]` (기존 행은 옮김) |
| `normalize_expression` | NFC → **NFKC**(전각·반각 같게, 악센트는 그대로 — D3). `norm_key` generated 칸은 다시 만들어 값 재계산(유일 인덱스 포함). TS `normalizeExpression`도 같이 |
| **쓰기 규칙** | 읽기는 RLS, 쓰기는 service_role(Edge Function)·security definer RPC. authenticated는 `captures`·`candidates`·`expressions`·`senses`·`contexts`·`quiz_items`·`quiz_sessions`의 insert·update·delete 회수 후 **칸 단위만**: `expressions(deleted_at)`·`senses(meaning)`·`captures(reviewed_at, dismissed_at)` update, `quiz_sessions` insert. `profiles` update·`events` insert·`user_languages`·`capture_tokens`(RPC)는 그대로 |
| apply_confirm | item `kind`·`translation`·`is_truncated`, sense `grammar`·`reading`·`tip`·`cefr_level`(이상값은 null). 잘린 문장이면 문장·번역은 저장하고 `uses_context` 문제는 안 만듦. AI 문제(c·e)는 payload에 없음 — 저장 뒤 백그라운드(#28) |
| add_sense | `(expression, meaning, example default null)` — 예문이 있으면 `contexts`(source `manual`) 1행 + 플래시카드 힌트. 2인자 버전은 지움(앱이 contexts에 직접 쓰던 9-4 예문 추가를 옮김) |
| today_quiz | `article` 대신 `grammar`·`reading`·`tip`·`context_translation` (옛 앱 호환으로 `article` = `grammar.article`도 같이) |
| complete_quiz_session | security definer + `auth.uid()` 소유 확인 (quiz_sessions update 회수 뒤에도 동작) |

**grammar 키 (언어별, CHECK 없음 — 앱은 아는 키만 읽음)**

| 언어 | 키 |
| --- | --- |
| es·fr·de·it·pt 등 성이 있는 언어 (명사) | `gender` (`m`·`f`·`n`), `article` (el·la·der·die·das…), `plural` |
| ja | `verb_class` (`godan`·`ichidan`·`irregular`), 형용사면 `adj_class` (`i`·`na`) |
| zh | `measure_word` (양사, 예: 个·本) |
| en 등 | 보통 `{}` |


## 9. 관리자 view (12/13, `20261213190000_admin_views.sql`)

plan.md §13.2·13.4. `admin` 스키마, service_role만 읽음(관리자 웹이 서버에서 secret 키로). 날짜는 Asia/Seoul. 테스트 `supabase/tests/db/admin_views.sql`.

| view | 내용 |
| --- | --- |
| `user_activity_days` | 사용자·활동한 날 (앱 열기·공유 전송·검토 확정·퀴즈 완료 이벤트 또는 캡처) |
| `daily_overview` | 최근 90일: 신규·DAU·WAU·캡처·실패·검토 확정·퀴즈 완료·LLM 비용 |
| `retention_cohort` | 가입일 묶음별 D1·D3·D7 |
| `onboarding_funnel` | `onboarding_step` 단계·행동별 |
| `share_funnel` | 일별 공유 열기·300자 초과·1-3 선택·전송·취소·실패, 공유/알림으로 앱 열기 |
| `capture_stats` · `analysis_errors` | 일·경로·언어별 결과·멈춤·분석 시간 p50/p95 · 실패 코드별 |
| `review_quality` · `sense_edits` | 후보 저장·버림·대기·고쳐서 저장·직접 입력·쉬운 단어 · 뜻 수정(검토·9-4) |
| `quiz_stats` · `card_states` · `quiz_sessions_daily` | 유형별 정답률·풀이 시간·채점 방식 · FSRS 상태·밀린 복습 · 세션 시작·완료 |
| `notification_settings` | 알림 켬·자동·직접 시간·받지 않을 시간·건너뛰기 |
| `content_levels` · `top_expressions` · `level_changes` | 언어·CEFR별 뜻(사용자 레벨 대비 쉬움·비슷·어려움) · 인기 표현 · 레벨 변경 |
| `llm_cost_daily` | 일·함수·모델·프롬프트 버전별 호출·실패·토큰·비용·지연 p50/p95 |
| `users` · `user_timeline` | 사용자별 요약(언어·캡처·표현·퀴즈·마지막 활동·비용) · 이벤트+캡처 타임라인 |
