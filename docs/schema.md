# 데이터 스키마

- 기준: 마이그레이션 9개를 모두 올린 상태 (클라우드 적용 여부는 `plan.md` §0)
- 실제 정의는 `supabase/migrations/`. 바꾸면 새 마이그레이션 + 이 파일을 같은 PR에서
- 원칙: 화면·문구는 쉽게 바꾸고, **무엇을 저장할지만 신중하게**

| 파일 | 내용 |
| --- | --- |
| `20261213011500_schema_v1.sql` | 테이블 12개, RLS, Storage, capture token |
| `20261213120000_rpc_v1.sql` | `apply_confirm`·`apply_review`·`today_quiz`·`complete_quiz_session`·`add_sense` |
| `20261213160000_v2_settings_llm_admin.sql` | `user_languages`, 설정 칸, `llm_calls`·`llm_prices`·`app_settings`, `evaluate_level`, `admin` 스키마, cards·review_logs 쓰기 회수 |
| `20261213180000_v3_lang_fk.sql` | 뜻 단위 `grammar`·`reading`·`tip`, 문맥 번역·잘림, `kind`, NFKC, FK 단순화, 쓰기 규칙 |
| `20261213190000_admin_views.sql` | 관리자 집계 view 19개 |
| `20261213200000_revoke_trigger_fn.sql` | 트리거 함수 RPC 실행 권한 회수 |
| `20261214130000_evaluate_level_no_temp.sql` | `evaluate_level`에서 임시 테이블을 빼고 CTE 집계로 (동작 같음, `db lint` 오탐 해소) |
| `20261215120000_admin_views_v2.sql` | 통계 제외(`excluded_users`)·H4 퀴즈 잔존·저장·분석 시간·설정 변경 view |
| `20261217120000_v4_feedback.sql` | 4차 피드백: `profiles.review_reminder`, 알림 설정 v3 모양, 앱 쓰기 칸 `senses(tip, deleted_at)`, `extra_quiz`, 오늘 목표를 채워야 streak(`complete_quiz_session`), `captures.analysis_started_at`(+ `admin.capture_stats` stuck 기준, 컬럼 그대로) |

테스트: `supabase/tests/db/`.

---

## 1. 핵심 결정

| # | 결정 | 이유 |
| --- | --- | --- |
| D1 | **표현 → 뜻 → 문맥** 3단 | 같은 표현의 다른 뜻, 9-4 뜻 추가, 'N번 저장함'을 한 구조로 |
| D2 | **복습 카드는 뜻마다 1장** | 새 뜻은 새 카드, 같은 뜻 재저장은 그 카드만 Again. 퀴즈엔 어느 뜻인지 힌트(예문·번역) |
| D3 | 표현은 `(user_id, lang, norm_key)`로 유일 | `norm_key` = NFKC → 소문자 → 공백 정리. **악센트 유지**(papa ≠ papá), 채점은 악센트 무시 + 올바른 표기 표시 |
| D4 | 'N번 저장함' = 표현의 문맥을 **캡처 단위로 센 수** `count(distinct coalesce(capture_id, id))` | 한 캡처에서 뜻 여러 개를 저장해도 1번 |
| D5 | 상태 라벨 칸 없음 | 필요하면 `cards.state`로 계산 |
| D6 | 알림 설정은 `profiles.notification_settings` JSON 한 칸 | 모양이 바뀌어도 칸은 그대로 |
| D7 | 분류값은 enum 대신 **text + CHECK** | 값 추가가 마이그레이션 한 줄. 예외: `cards.state`는 ts-fsrs 숫자(0~3) |
| D8 | AI 원본 출력(`captures.llm_output`)·프롬프트 버전 저장 | **MVP 기간 한정**, 디버그·프롬프트 개선용 |
| D9 | 답 원문 `review_logs.answer_text` 저장 (빈칸·작문, 500자) | **MVP 기간 한정**, 정식 서비스 전 재검토 |
| D10 | 화면에 나오는 모든 문제는 `quiz_items` 한 행 | 퀴즈 로직에 예외가 없음 |
| D11 | 난이도·문법·읽기·팁은 **뜻 단위** | papel 종이 A1 / 역할 B1, el capital / la capital, 行 xíng / háng |
| D12 | 읽기는 RLS, 쓰기는 Edge Function·security definer RPC | FSRS·저장 묶음이 한 곳에서만 일어남 |

---

## 2. 테이블

모든 테이블에 `user_id`가 있고 RLS는 `user_id = auth.uid()` 한 줄.

### 사용자·설정

**profiles** — 가입(익명 포함) 트리거가 생성
| 칸 | 타입 | 비고 |
| --- | --- | --- |
| id | uuid PK | = auth.users.id |
| native_lang | text | 기본 'ko' (뜻 풀이 언어) |
| target_lang | text | 지금 보고 있는 언어. 온보딩 전 null |
| auto_save | bool | 기본 false (온보딩 0-3에서 미리 선택) |
| quiz_size | smallint | 5~30, 5 단위, 기본 20 |
| hide_easy | bool | 쉬운 단어 가리기, 기본 true |
| review_reminder | bool | 검토할 표현이 남았는데 '학습 시작'을 누르면 먼저 안내, 기본 true (v4) |
| notification_settings | jsonb | 아래 |
| timezone | text | 앱 열 때 기기 값으로 갱신 |
| streak_days · last_study_date | int · date | 퀴즈 세션 완료 때, **오늘 목표를 채웠을 때만** 갱신 (v4, §4) |
| onboarded_at · created_at · updated_at | timestamptz | |
| level · freeze_available | | 안 씀, 다음 정리 때 삭제 |

```json
{ "enabled": true, "skipped": false, "daily_count": 2, "quiet": ["23:00", "08:00"], "streak_nudge": true }
```
v3 모양(v4, 12/17 알림 개편): `daily_count` = 하루 최대 일반 알림 2~5, `quiet` = 방해 금지 [시작, 끝](항상 있음), `streak_nudge` = Streak 지키기 알림. 발송 시각은 앱이 최근 14일 학습 시작 시각으로 계산(`apps/mobile/src/lib/notify-plan.ts`). 옛 키 `auto_time`·`times`·`nudge_time`·`study_time`은 남아 있지만 안 씀(정리 예정).

**user_languages** — PK `(user_id, lang)`
| 칸 | 비고 |
| --- | --- |
| lang | 'en'·'es'·'ja'·'zh' |
| level | CEFR A1~C2 (화면은 A1~B2) |
| level_auto | 적응형 레벨. '잘 모르겠어요'면 켬, 직접 고르면 끔 |
| level_changed_at | 쿨다운 기준 |
| position | 언어 칩 순서 |

**capture_tokens** — 공유 확장 인증
`id, user_id, token_hash(sha256 hex, unique), label, created_at, last_used_at, revoked_at`. 원문(`pqc_…`)은 기기 App Group에만.

### 입력·검토

**captures** — 입력 1건
| 칸 | 비고 |
| --- | --- |
| lang | 보낸 순간의 지금 언어 → 분석이 입력 언어를 알아내면 그 언어로 바뀜 (extract_v3, 학습 언어에 없으면 `user_languages`에 A1·자동으로 추가) |
| source | `share_text`·`share_image`·`in_app_text`·`in_app_image`·`ask`·`llm_import` |
| raw_text | 텍스트 입력은 300자 이하 |
| image_path | Storage `captures/{user_id}/{id}.jpg` (비공개, 10MB, jpeg·png·heic·webp). '인식 영역 다시 지정'이면 `{id}-r{시각}.jpg`로 바뀌고 원본은 지움 |
| source_app | 공유한 앱 (알 때만) |
| status | `analyzing`·`done`·`failed`·`duplicate` |
| error | 실패 코드 (`llm_http_401`·`no_expressions`·`unsupported_language`·`llm_budget_exceeded` 등) |
| model · prompt_version · llm_output | D8 |
| created_at · analyzed_at · reviewed_at · dismissed_at | 검토 목록 상태 |
| analysis_started_at | 마지막 분석 시작 (기본 now(), 다시 시도·영역 다시 지정 때 /analyze가 갱신). '2분 넘게 분석 중 → 멈춤' 판단 기준 (v4) |

**candidates** — AI가 제안한 표현
| 칸 | 비고 |
| --- | --- |
| capture_id · position | |
| expression · base_form · norm_key | `norm_key`는 DB 계산(generated) |
| kind · pos | `word`·`phrase`·`idiom` |
| recommended · is_easy | 추천 / 쉬운 단어(접힘) |
| senses jsonb | `[{meaning, reading, cefr, grammar, tip, in_context, matched_sense_id}]` |
| context_sentence · context_translation · context_truncated | 원문 속 문장 |
| origin | `ai`·`manual`(5-4) |
| state | `pending`·`saved`·`discarded` |
| edited | 뜻을 고쳤는지 (H2) |
| quiz_seed | 안 씀, 다음 정리 때 삭제 |

### 학습 데이터

**expressions**
`id, user_id, lang, text, base_form, norm_key, kind, created_at, updated_at, deleted_at`
유일 인덱스 `(user_id, lang, norm_key) where deleted_at is null`.

**senses**
| 칸 | 비고 |
| --- | --- |
| expression_id | |
| meaning | 뜻 풀이 (모국어) |
| pos · cefr_level | |
| grammar jsonb | 언어별 키, 아래 표 |
| reading | ja 히라가나 · zh 성조 병음, 그 밖 null |
| tip | 쓰임 팁, 없으면 null. 9-4 편집에서 사용자가 고칠 수 있음 (v4) |
| created_by | `ai`·`user` |
| deleted_at | soft delete — 9-4 편집 '이 뜻 삭제'(v4) |

**contexts** — 저장할 때마다 1행
`id, sense_id, user_id, sentence, translation, is_truncated, source, capture_id, source_app, saved_at`
- 원문에서 쓰이지 않은 '다른 뜻'은 `sentence = null` (행은 남겨서 출처는 유지)
- 잘린 문장(`is_truncated`)이면 저장 문맥 문제(b·d)를 안 만듦

**cards** — 뜻마다 1장 (ts-fsrs 5.4)
`id, sense_id(unique), user_id, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state(0 New·1 Learning·2 Review·3 Relearning), last_review, created_at`. 인덱스 `(user_id, due)`.

**quiz_items** — 출제되는 문제
| 칸 | 비고 |
| --- | --- |
| type | `flashcard`(a)·`cloze_saved`(b)·`cloze_ai`(c)·`compose_saved`(d)·`compose_ai`(e) |
| context_id | b·d일 때 |
| prompt jsonb | 문장·빈칸 위치·힌트·플래시카드 예문(`example`). 빈칸은 문장 번역 `translation`(cloze_ai는 처음부터, cloze_saved는 12/17부터 — 퀴즈 빈칸 아래 보조 글) |
| accepted_answers | 규칙 채점 정답 후보 (ja·zh는 읽기 포함) |
| model_answer | 작문 모범 답안 |
| status | `ready`·`used`·`retired`. AI 문제는 한 번 쓰면 `used` |

**quiz_sessions**
`id, user_id, local_date, started_at, completed_at, seen_count, composed_count, correct_count`

**review_logs** — 문제 하나 풀 때마다 1행
| 칸 | 비고 |
| --- | --- |
| card_id · quiz_item_id · session_id | 재저장이면 quiz_item·session 없음 |
| rating | FSRS 1~4 (정답 Good 3, 오답 Again 1, 플래시카드 다시·어려움·쉬움 = 1·2·3) |
| is_correct | 플래시카드는 null |
| judged_by | `rule`·`llm`·`self`·`resave` |
| judge_status | `pending`·`done` |
| answer_text | D9 |
| feedback | 작문 AI 피드백 |
| fsrs_log | 이전 상태 (되돌리기·재계산용) |
| latency_ms · created_at | |

### 기록·운영

**events** — `id(bigint), user_id, name, props jsonb, client_ts, created_at`. 이벤트 목록은 §6.

**llm_calls** — LLM 호출 1번 = 1행. service_role만
`created_at, user_id(삭제돼도 남김), fn(analyze·sense_match·grade·next_item·define·ask·other), model, effort, prompt_version, capture_id, review_log_id, input/output/cache_read/cache_write_tokens, latency_ms, ok, error_code, cost_usd`
- `cost_usd`는 트리거(`llm_calls_set_cost`)가 호출일 가격표로 계산. 가격표에 없는 모델은 0

**llm_prices** — PK `(model, effective_from)`, USD/100만 토큰. 시드: `claude-haiku-5-5` 0.10 / 0.50 (캐시 읽기 0.01, 쓰기 0.125), 10만 토큰 초과 0.50 / 2.50

**app_settings** — `key, value jsonb`: `llm_daily_budget_usd`(1.0), `usd_krw`, `adaptive_level`(수치)

### grammar 키

| 언어 | 키 |
| --- | --- |
| es 등 성이 있는 언어 (명사) | `gender`(`m`·`f`·`n`), `article`, `plural` |
| ja | `verb_class`(`godan`·`ichidan`·`irregular`), `adj_class`(`i`·`na`) |
| zh | `measure_word` |
| en | 보통 `{}` |

CHECK 없음. 앱은 아는 키만 읽고, 성 표기는 `gender`만 봄.

---

## 3. 흐름별로 생기는 행

| 상황 | 생기는 행 |
| --- | --- |
| 공유 1번 | captures 1 → 분석 뒤 candidates N |
| 새 표현 저장 | expressions 1, 뜻마다 senses·contexts·cards 1, quiz_items(a·b·d 바로, c·e는 백그라운드) |
| 같은 표현·새 뜻 | senses·contexts·cards +1 → "새 뜻이 추가됐어요" |
| 같은 뜻 재저장 | contexts +1, 그 카드 Again, review_logs 1(`resave`) → "이미 저장된 표현이에요." |
| 퀴즈 한 문제 | review_logs 1, cards 갱신, quiz_items.status |
| LLM 호출 | llm_calls 1 |

### 뜻 매칭
1. 입력 문장의 n-gram(띄어쓰기 언어는 1~4단어, ja·zh는 1~4글자, 최대 400개)과 겹치는 기존 `norm_key`의 뜻 목록을 프롬프트에 넣음
2. Haiku가 뜻마다 `matched_sense_id` 또는 null. **애매하면 새 뜻**
3. 활용형이라 1번에서 못 찾았는데 추출 뒤 `norm_key`가 겹치면 그 후보만 low 호출로 다시 매칭

---

## 4. RPC

| 함수 | 누가 | 하는 일 |
| --- | --- | --- |
| `apply_confirm(user, payload)` | service_role (`/confirm`·`analyze`) | 새 표현·새 뜻·재저장·문제 생성·후보 상태·이벤트를 한 번에 |
| `apply_review(user, payload)` | service_role (`/grade`) | 카드 갱신·review_logs·문제 사용·세션 집계 |
| `today_quiz(limit)` | 앱 | due 카드마다 문제 1개. New → 플래시카드, Learning → 빈칸, Review → 빈칸·작문 번갈아 |
| `extra_quiz(limit)` | 앱 | '추가 학습하기' — 아직 기한이 안 된 카드를 기한이 가까운 순으로, 모양·문제 고르기는 today_quiz와 같음. 채점은 같은 /grade(FSRS 갱신) (v4) |
| `complete_quiz_session(session)` | 앱 (definer) | 완료 시각, **오늘 목표 달성 시에만** streak(같은 날 그대로·어제 했으면 +1·아니면 1). 목표 = 오늘(세션 local_date) 모든 세션에서 푼 문제 ≥ `quiz_size` 또는 지금 언어에 (오늘 아직 안 푼) 기한 지난 카드가 없음. `solved_today`·`goal`·`goal_met`·`evaluate_level` 결과를 같이 돌려줌 (v4) |
| `add_sense(expression, meaning, example)` | 앱 (definer) | 9-4 뜻 추가 + 카드 + 플래시카드, 예문 있으면 contexts. 앱이 이어서 `/sense-items`를 불러 예문 문제(b·d)·AI 문제(c·e)를 만듦 |
| `evaluate_level(user, lang)` | service_role | 적응형 레벨 한 단계 조정 (수치는 `plan.md` §7) |
| `create_capture_token(label)` | 앱 | 원문 토큰을 한 번만 돌려줌 |
| `llm_budget_status()` | service_role | 오늘(서울) 지출·상한 |

RPC는 `user_id`를 인자로 받지 않고 부모 행에서 꺼내 씀. 앱이 부르는 RPC는 소유자 = `auth.uid()` 확인.

---

## 5. 보안·권한

- anon은 아무것도 못 함. service_role(Edge Function)은 RLS 우회
- authenticated(앱)
  - 읽기: 자기 행 전부 (llm·app_settings 제외)
  - 쓰기: `profiles` update, `user_languages` 전부, `events` insert, `quiz_sessions` insert, 칸 단위 update — `expressions(deleted_at)`·`senses(meaning, tip, deleted_at)`(v4)·`captures(reviewed_at, dismissed_at)`
  - 나머지(카드·채점·뜻·문맥·문제·후보 insert 등)는 Edge Function·RPC로만
- `admin` 스키마 view는 service_role만. 클라우드는 대시보드 Exposed schemas에 `admin` 추가 필요
- Storage `captures` 버킷 비공개, 경로 첫 폴더 = user_id
- 삭제: 표현·뜻은 soft delete. 계정 삭제 → 전부 cascade. capture를 지우면 candidates는 같이, `contexts.capture_id`만 null

---

## 6. 이벤트

| 이름 | props | 쓰는 곳 |
| --- | --- | --- |
| `app_opened` | `from: notification·share·direct`, `platform` | 활성·H1 |
| `onboarding_step` | `step, action(next·back·skip), lang?` | 온보딩 퍼널 — **12/17부터 안 남김**(익명 계정을 온보딩 끝에 만들어서). 옛 데이터만 |
| `onboarding_completed` | `langs, levels, auto_save, notifications, daily_count` | 온보딩 끝 한 번 |
| `share_opened`·`share_over_limit`·`share_cancelled` | | H1 (확장이 모았다가 앱 열 때 전송) |
| `share_selection` | `sentences_total, sentences_selected, chars, edited` | 1-3 |
| `share_sent` | | H1 (`/capture`가 서버에서 기록) |
| `review_confirmed` | `edited, manual_added` | H2 |
| `sense_edited` | `sense_id, where(review·detail), fields?` | H2 |
| `sense_deleted` | `sense_id` | 9-4 뜻 삭제 |
| `resave_detected` | | H4 |
| `quiz_completed` | `seen, composed, correct, first_today, solved_today, goal, goal_met` | H4 |
| `setting_changed` | `key, from, to` | 알림·설정 |
| `level_changed` | `lang, from, to, reason(auto·manual)` | 적응형 레벨 |

---

## 7. 관리자 view (`admin` 스키마, 날짜는 Asia/Seoul)

통계 제외: 아래 view는 `excluded_users`의 사용자를 뺀다 — 개발 계정(이메일 있는 계정, `app_settings.stats_exclude_dev` 기본 true) + 관리자가 고른 사용자(`stats_excluded_user_ids`). **안 빼는 것**: `llm_cost_daily`·`daily_overview.llm_cost_usd`(실제 지출), `users`·`user_timeline`(모두 보이고 `users.excluded`에 이유).

| view | 내용 |
| --- | --- |
| `excluded_users` | 통계에서 뺄 사용자·이유(`dev`·`manual`) |
| `user_activity_days` | 사용자·활동한 날 (앱 열기·공유 전송·검토 확정·퀴즈 완료 또는 캡처) |
| `daily_overview` | 최근 90일 신규·DAU·WAU·캡처·실패·확정·퀴즈 완료·비용. 신규 = 계정 생성 = 12/17부터 '온보딩을 끝낸 사람' |
| `retention_cohort` | 가입일 묶음별 D1·D3·D7 활동 + q1·q3·q7 퀴즈 세션 완료(H4) |
| `onboarding_funnel` | 단계·행동별 — 12/17부터 새 데이터 없음(onboarding_step 안 남김). 관리자 웹이 읽어서 view는 남김 |
| `share_funnel` | 공유 열기·초과·선택·전송·취소·실패, 공유·알림으로 앱 열기, 1-3 고른/전체 문장 합·직접 고침. 날짜는 `client_ts`(서버 수신 7일 안일 때) — 공유 시트 이벤트가 앱을 열 때 늦게 올라와서 |
| `capture_stats` · `capture_latency_daily` · `analysis_errors` | 경로·언어별 결과·분석 시간(stuck = 마지막 분석 시작에서 2분 넘게 analyzing, v4) · 일별 전체 p50/p95 · 실패 코드별 |
| `review_quality` · `sense_edits` · `saves_daily` | 저장·버림·대기·고쳐서 저장·직접 입력 · 뜻 수정 · 저장 문맥·재저장·새 뜻(AI/직접) |
| `quiz_stats` · `card_states` · `quiz_sessions_daily` | 유형별 정답률·풀이 시간·채점 방식 · FSRS 상태·밀린 복습 · 세션 시작·완료·완료한 사용자 |
| `notification_settings` · `setting_changes` | 알림 켬·자동·직접 시간·받지 않을 시간·건너뛰기 · `setting_changed` 키별 횟수 |
| `content_levels` · `top_expressions` · `level_changes` | 레벨 대비 난이도 · 인기 표현 · 레벨 변경 |
| `llm_cost_daily` | 일·함수·모델·프롬프트 버전별 호출·토큰·비용·지연 |
| `users` · `user_timeline` | 사용자 요약(+`excluded`) · 이벤트+캡처 타임라인 |


### 7.1 관리자 웹(별도 레포 `HYE0NU/PQRST_admin`)이 읽는 것

관리자 웹 쿼리는 이름을 문자열로 쓰고 타입 생성이 없어서, 아래를 바꾸면 **관리자 웹 빌드는 통과하고 화면을 열 때 깨진다.** 아래 테이블·view의 컬럼을 지우거나 이름을 바꾸는 마이그레이션은 관리자 레포를 먼저 고친 뒤 반영한다. 마이그레이션 SQL은 이 레포에만 둔다.

| 종류 | 이름 | 쓰는 화면 |
| --- | --- | --- |
| `admin` view | 위 표의 view 전부 (`user_activity_days` 제외) | 오늘 요약·지표·사용자·비용·설정 |
| public 테이블 (secret 키) | `captures`, `candidates`, `contexts` → `senses`(meaning, cefr_level, grammar, reading) → `expressions`(text, base_form), `llm_calls` | 캡처 목록·상세 |
| public 테이블 (secret 키) | `events` (`name = 'app_opened'`, `props->>platform`) | 오늘 요약 '플랫폼별' |
| public 테이블 (secret 키) | `app_settings` (`usd_krw`, `llm_daily_budget_usd`, 통계 제외, `adaptive_level`) | 비용·설정 |
| public 테이블 (secret 키) | `llm_prices` (읽기만) | 비용 가격표 |
| Storage | `captures` 버킷 (signed URL 5분) | 캡처 상세 이미지 |

- `admin` 스키마는 클라우드 대시보드 Exposed schemas에 들어 있어야 함(로컬은 `supabase/config` 설정)

---

## 8. 다음 정리 때 지울 것

- `profiles.level`, `profiles.freeze_available`, `notification_settings.study_time`
- 전환기 트리거 `profiles_sync_user_language` (앱이 `user_languages`에 직접 쓰게 된 뒤)
- `candidates.quiz_seed`
- `today_quiz`의 옛 앱 호환 `article`
- `notification_settings`의 v2 키 `auto_time`·`times`·`nudge_time` (v4부터 안 씀)
- `onboarding_step` 이벤트·`admin.onboarding_funnel` (관리자 웹에서 뺀 뒤)
