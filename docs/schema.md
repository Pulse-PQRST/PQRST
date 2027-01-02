# 데이터 스키마

- 아래 표의 마이그레이션을 모두 올린 상태를 기준으로 쓴다. 클라우드에 어디까지 들어갔는지는 `plan.md` §0에 있다.
- 실제 정의는 `supabase/migrations/`에 있다. 바꿀 때는 새 마이그레이션과 이 파일을 같은 PR에서 고친다.
- 원칙: 화면과 문구는 쉽게 바꾸고, 무엇을 저장할지만 신중하게 정한다.

| 파일 | 내용 |
| --- | --- |
| `20261213011500_schema_v1.sql` | 테이블 12개, RLS, Storage, capture token |
| `20261213120000_rpc_v1.sql` | `apply_confirm`, `apply_review`, `today_quiz`, `complete_quiz_session`, `add_sense` |
| `20261213160000_v2_settings_llm_admin.sql` | `user_languages`, 설정 칸, `llm_calls`, `llm_prices`, `app_settings`, `evaluate_level`, `admin` 스키마, cards·review_logs 쓰기 권한 회수 |
| `20261213180000_v3_lang_fk.sql` | 뜻 단위 `grammar`, `reading`, `tip`, 문맥 번역과 잘림, `kind`, NFKC, FK 단순화, 쓰기 규칙 |
| `20261213190000_admin_views.sql` | 관리자 집계 view 19개 |
| `20261213200000_revoke_trigger_fn.sql` | 트리거 함수의 RPC 실행 권한 회수 |
| `20261214130000_evaluate_level_no_temp.sql` | `evaluate_level`에서 임시 테이블을 빼고 CTE로 집계. 동작은 같고 `db lint` 오탐을 없앴다. |
| `20261215120000_admin_views_v2.sql` | 통계 제외(`excluded_users`), H4 퀴즈 잔존, 저장·분석 시간, 설정 변경 view |
| `20261217120000_v4_feedback.sql` | 4차 피드백. `profiles.review_reminder`, 알림 설정 v3 모양, 앱이 쓰는 칸 `senses(tip, deleted_at)`, `extra_quiz`, 오늘 목표를 채워야 streak(`complete_quiz_session`), `captures.analysis_started_at` |
| `20261218120000_capture_stats_stuck.sql` | `admin.capture_stats`의 stuck을 `analysis_started_at` 기준으로 센다. 컬럼은 그대로다. |
| `20261218130000_email_linked_users.sql` | 이메일을 연결한 사용자(`app_metadata.email_linked`)는 개발 계정으로 치지 않는다(`admin.excluded_users`). `/link-email`이 쓰는 `auth_email_taken` |
| `20261218140000_streak_needs_solve.sql` | `complete_quiz_session`: 기한 카드가 없어도 그날 한 문제 이상 풀어야 오늘 목표 달성. 건너뛰기만 한 세션으로 streak이 늘지 않게 |
| `20261219120000_mcp_review_due.sql` | MCP(`get_today_review`)용 `review_due(lang, limit)`. 읽기만 한다. |
| `20261222100000_install_events.sql` | 계정이 생기기 전 로그 `install_events`, `log_install_events` RPC, `admin.installs`, `admin.install_funnel` |
| `20261222110000_retention_weekly.sql` | 주 단위 리텐션 `admin.retention_weekly` |
| `20261222120000_quiz_five_sentences.sql` | 뜻마다 새 문장 5개를 돌려 쓰고, 익숙해지면 새 문장으로 출제. `pick_quiz_item`, `card_is_familiar` |
| `20261222130000_starter_decks.sql` | 기본 덱 `deck_cards`, `list_decks`, `add_deck`. 덱에서 넣은 것은 저장 통계에서 뺀다. |
| `20261222130100_starter_deck_content.sql` | 기본 덱 내용 480개. `supabase/scripts/build-decks.ts`가 만든 파일이다. |
| `20261222150000_feedback.sql` | 의견 보내기 `feedback` |
| `20261223100000_deck_topics.sql` | 주제별 덱. `deck_cards.topic`, `add_deck`의 `p_topics`, `list_topic_decks` |
| `20261223100101`~`100105` `_deck_content_<언어>.sql` | 주제 덱 내용 3,000개와 프랑스어 기본 덱 120개. `build-decks.ts`가 만든 파일이다. |
| `20261226120000_tags.sql` | 태그. `tags`, `expression_tags`, `save_tag`, `set_expression_tags`, `apply_auto_tags`, `deck_cards.tags`. `list_decks`를 지움 |
| `20261226130000_deck_cleanup.sql`, `130001`~`130005` `_deck_content_<언어>.sql` | 시험 덱과 주제 없는 덱을 지우고, 주제 덱 2,400개에 번역의 굵은 표시, 요미가나, 태그를 넣음 |
| `20261226140000_duplicate_senses.sql` | 같은 뜻 두 번 넣지 않기. `meaning_parts`, `add_sense`의 `sense_exists` |
| `20261226150000_spelling_variants.sql` | 표기만 다른 표현을 한 표현으로. `expressions.match_key`, `kana_key`, `expression_match_key`, `owned_expressions`, `find_owned_senses`, `owns_deck_card`. `apply_confirm`, `add_deck`, `list_topic_decks`도 이 기준을 쓴다 |
| `20261226160000_review_tags.sql` | 검토에서 태그. `candidates.tags`, `confirm_with_tags` |
| `20261226170000_sentence_form.sql` | 플래시카드 예문에 나온 형태. `sentence_form`, `today_quiz`·`extra_quiz`의 `form` |
| `20261226180000_ai_consent.sql` | AI 전송 동의 시각 `profiles.ai_consent_at` |
| `20261227100000_due_by_date.sql` | 복습을 날짜 기준으로(`local_day_end`), 채점 요청 번호 `review_logs.request_id`·`result` |
| `20261227110000_exclude_smoke.sql` | 스모크 테스트 계정을 통계에서 뺀다(`admin.excluded_users`의 `smoke`) |
| `20261227120000_oauth_token_scope.sql` | Claude 연동(OAuth) 토큰을 MCP 도구에만 쓰게 한다. `check_request`(PostgREST가 요청마다 먼저 부름), Storage 제한 정책. `docs/mcp.md` 참고 |
| `20261227130000_ai_limit_security.sql` | 한 사람 하루 AI 한도(`llm_reserve`, `llm_holds`), 앱이 쓰는 칸의 크기 제한과 쓰기 권한 정리(`profiles`, `events`, `senses`), `log_install_events` 하루 상한, 이상한 값에도 열리는 `share_funnel`·`retention_weekly` |
| `20261227140000_daily_deck.sql` | 하루 덱. `quiz_sessions.mode`, 남은 문제를 세는 공통 함수(`study_cards`, `study_goal`), `today_status`, 덱 고르기(`pick_today`, `pick_extra`), 채점할 때마다 연속학습 갱신(`mark_study_day`) |
| `20261227150000_oauth_disconnect.sql` | 앱에서 Claude 연결을 끊으면 만료 전 토큰도 바로 막는다. `oauth_session_active`(service_role만), `check_request`가 `review_due`에서도 확인 |
| `20261227160000_session_date.sql` | 앱이 만드는 세션의 날짜를 서버와 하루 안으로 맞춤(`quiz_session_date`), 날짜가 틀린 세션은 연속학습에 쓰지 않음, `retention_weekly`가 이상한 세션 날짜에도 열림 |
| `20261227170000_quiz_item_quality.sql` | 정답이 또 보이거나 낱말 가운데를 가린 빈칸 문제를 뺌, 뜻을 고치면 옛 뜻의 AI 문제와 플래시카드 AI 예문을 뺌(`senses_meaning_changed`) |
| `20261227180000_server_limits.sql` | 하루에 보낼 수 있는 글과 사진(`capture_limit_reached`, 트리거 `captures_daily_limit`), 저장소 직접 올리기 권한 회수, `revoke_capture_token`, `connected_app_uris`, 가격을 모르는 모델은 가장 비싼 가격(`llm_price`), 관리자 view 3개와 `quiz_completed` 중복 바로잡기 |
| `20261227190000_study_rules.sql` | 동작은 그대로 두고 겹친 규칙을 한 벌로. 그날 채점한 카드의 상태(`study_logs`), 퀴즈에 보내는 모양(`quiz_cards`). `today_quiz`·`extra_quiz`·`study_cards`·`study_goal`·`pick_today`·`pick_extra`를 다시 정의 |
| `20261227200000_quiz_context.sql` | 저장한 문장으로 만든 문제에는 그 문장과 번역을 보냄(`quiz_cards`). 전에는 가장 최근 문장을 보내서, 같은 표현을 다시 저장하면 작문 문제의 번역이 사라졌다 |
| `20261227210000_privacy_consent.sql` | 개인정보 수집·이용 동의와 나이 확인 시각 `profiles.privacy_consent_at`, AI 전송에 동의하지 않은 계정의 AI 호출을 `llm_reserve`에서 막음 |
| `20261227220000_abuse_limits.sql` | AI를 부르는 중에 계정을 지워도 비용이 예산에 남게, 앱이 바로 쓰는 표(`events`, `feedback`, `quiz_sessions`)와 공유 토큰·Claude로 저장하기의 하루 상한, `capture_tokens`에 바로 쓰기 회수 |
| `20261227230000_deck_content_es.sql` | 스페인어 덱 480개를 다시 검토해 빠진 정답과 번역의 굵은 표시를 고침. 이미 내 표현으로 복사된 것은 그대로 둔다 |
| `20261227240000_real_delete.sql` | 지운 글·표현·뜻의 내용을 서버에서도 바로 지움('항목 삭제'), `captures.purged_at`, `purged_photos`, `add_sense`의 `p_replacing` |
| `20261228100000_deck_content_fr.sql` | 프랑스어 덱 480개를 다시 검토해 번역의 굵은 표시, 빠지거나 틀린 정답을 고침. 이미 내 표현으로 복사된 것은 그대로 둔다 |
| `20261228100001_deck_es_enseguida.sql` | 스페인어 덱 `enseguida`의 맞지 않는 정답 하나를 뺌 |
| `20261228100002_deck_content_en.sql` · `…03_…_ja.sql` · `…04_…_zh.sql` | 영어·일본어·중국어 덱도 같은 방법으로 다시 검토해 고침. 뜻이 늘어난 것은 넷(`生气` 등)이고 앞의 뜻은 그대로라 이미 추가한 사람에게 다시 들어가지 않는다 |
| `20261228110000_deck_content_es.sql` | 스페인어 덱을 점수로 검토해 난이도 이동 등 51개, 새 표현 20개, 제외 2개, 뜻풀이·예문·정답을 고침. 498개(B2만 30개를 넘음). 이미 내 표현으로 복사된 것은 그대로 둔다 |
| `20261228113000_quality_consent.sql` | 품질 개선용 열람 동의(선택) 시각 `profiles.quality_consent_at`. 이미 동의한 계정(팀원뿐)의 다른 동의는 그대로 둠 |
| `20261228120000_review_after_delete.sql` | 채점하는 사이 표현을 지우거나 뜻을 고친 경우(`apply_review`). 지운 표현의 답·피드백은 다시 남기지 않고, 빼 둔 AI 작문은 `retired`로 둔다 |
| `20261228130000_feedback_once.sql` | 같은 사람이 한 시간 안에 다시 보낸 같은 의견은 하나만 남김 (답을 받지 못해 다시 누른 것) |
| `20261229110000_new_account_defaults.sql` | 새 계정의 기본값. 하루 알림 2 → 3번, 하루 문제 20 → 15개. 이미 있는 계정은 그대로 둔다 |
| `20261229120000_llm_daily_budget_2usd.sql` | 전체 하루 LLM 상한을 $1에서 $2로 올림 |
| `20261231140000_invite_requests.sql` | 안내 웹페이지의 iPhone 초대 신청. `invite_requests`, `request_invite` |
| `20261231150000_web_inquiry.sql` | 안내 웹페이지의 문의를 `feedback`에 받음. `feedback.user_id`를 비울 수 있게 하고 `email`, `consented_at` 추가. `send_inquiry` |
| `20270103120000_web_push.sql` | 임시 웹앱의 알림. `push_subscriptions`, `push_queue`, `sync_push_plan`, `claim_push`, 5분마다 도는 `push_tick`. `pg_cron`과 `pg_net`을 처음 쓴다 |

테스트는 `supabase/tests/db/`에 있다.

---

## 1. 핵심 결정

| # | 결정 | 이유 |
| --- | --- | --- |
| D1 | 표현, 뜻, 문맥 3단 구조 | 같은 표현의 다른 뜻, 9-4 뜻 추가, 'N번 저장함'을 한 구조로 다룬다. |
| D2 | 복습 카드는 뜻마다 1장 | 새 뜻이면 새 카드를 만들고, 같은 뜻을 다시 저장하면 그 카드만 Again. 퀴즈에는 어느 뜻인지 힌트(예문, 번역)를 준다. |
| D3 | 표현은 `(user_id, lang, norm_key)`로 유일 | `norm_key`는 NFKC, 소문자, 공백 정리 순으로 만든다. 악센트는 유지한다(papa ≠ papá). 채점은 악센트를 무시하고 올바른 표기를 보여 준다. |
| D4 | 'N번 저장함'은 표현의 문맥을 캡처 단위로 센 수 `count(distinct coalesce(capture_id, id))` | 한 캡처에서 뜻 여러 개를 저장해도 1번이다. |
| D5 | 상태 라벨 칸 없음 | 필요하면 `cards.state`로 계산한다. |
| D6 | 알림 설정은 `profiles.notification_settings` JSON 한 칸 | 모양이 바뀌어도 칸은 그대로 둔다. |
| D7 | 분류값은 enum 대신 text + CHECK | 값 추가가 마이그레이션 한 줄이다. 예외로 `cards.state`는 ts-fsrs 숫자(0~3)다. |
| D8 | AI 원본 출력(`captures.llm_output`)과 프롬프트 버전 저장 | MVP 기간에만. 디버그와 프롬프트 개선용이다. |
| D9 | 답 원문 `review_logs.answer_text` 저장 (빈칸·작문, 500자) | MVP 기간에만. 정식 서비스 전에 다시 본다. |
| D10 | 화면에 나오는 모든 문제는 `quiz_items` 한 행 | 퀴즈 로직에 예외가 없다. |
| D11 | 난이도, 문법, 읽기, 팁은 뜻 단위 | papel 종이 A1 / 역할 B1, el capital / la capital, 行 xíng / háng |
| D12 | 읽기는 RLS, 쓰기는 Edge Function과 security definer RPC | FSRS 계산과 저장 묶음이 한 곳에서만 일어난다. |

---

## 2. 테이블

모든 테이블에 `user_id`가 있고, RLS는 `user_id = auth.uid()` 한 줄이다. `tags`만 기본 태그(`user_id`가 null)도 읽을 수 있다.

### 사용자·설정

**profiles**: 가입(익명 포함) 트리거가 만든다.
| 칸 | 타입 | 비고 |
| --- | --- | --- |
| id | uuid PK | = auth.users.id |
| native_lang | text | 뜻 풀이 언어. 기본 'ko'. 'ko', 'en', 'ja', 'zh', 'es', 'fr'만 된다 |
| target_lang | text | 지금 보고 있는 언어. 온보딩 전에는 null |
| auto_save | bool | 기본 false. 온보딩에서 직접 고른다 (미리 골라 둔 것 없음). |
| quiz_size | smallint | 5~30, 5 단위, 기본 15. 온보딩에서 고른다 |
| hide_easy | bool | 쉬운 단어 가리기. 기본 true |
| privacy_consent_at | timestamptz | 개인정보 수집·이용에 동의하고 만 14세 이상이라고 확인한 시각. null이면 앱이 동의 화면을 먼저 보이고 공유 저장을 막는다. 모으는 정보나 목적이 바뀌면 null로 되돌려 다시 받는다. |
| ai_consent_at | timestamptz | 외부 AI로 보내는 것에 동의한 시각. null이면 앱은 위와 같이 하고, 서버도 AI를 부르지 않는다(`llm_reserve`). 보내는 정보나 받는 곳이 바뀌면 null로 되돌려 다시 받는다. |
| quality_consent_at | timestamptz | 팀이 글과 사진을 보고 품질을 높이는 데 동의한 시각(선택). null이면 동의하지 않은 것이고 앱은 똑같이 동작한다. 설정에서 끄면 null이 된다. null인 사람의 글과 사진은 오류와 문의를 확인할 때만 본다. |
| review_reminder | bool | 검토할 표현이 남았는데 '학습 시작'을 누르면 먼저 안내한다. 기본 true |
| notification_settings | jsonb | 아래 참고 |
| timezone | text | 앱을 열 때 기기 값으로 갱신 |
| streak_days, last_study_date | int, date | 퀴즈 세션을 마칠 때 오늘 목표를 채웠으면 갱신 (§4) |
| onboarded_at, created_at, updated_at | timestamptz | |
| level, freeze_available | | 안 쓴다. 다음 정리 때 지운다. |

```json
{ "enabled": true, "skipped": false, "daily_count": 3, "quiet": ["23:00", "08:00"], "streak_nudge": true }
```
지금 쓰는 v3 모양이다.
- `daily_count`: 하루 최대 일반 알림 수, 2~5, 기본 3
- `quiet`: 방해 금지 [시작, 끝]. 항상 있다.
- `streak_nudge`: Streak 지키기 알림
- 보내는 시각은 앱이 최근 14일 학습 시작 시각으로 계산한다(`apps/mobile/src/lib/notify-plan.ts`).
- 옛 키 `auto_time`, `times`, `nudge_time`, `study_time`은 남아 있지만 쓰지 않는다. 나중에 정리한다.

**user_languages**: PK `(user_id, lang)`
| 칸 | 비고 |
| --- | --- |
| lang | 'en', 'es', 'fr', 'ja', 'zh' |
| level | CEFR A1~C2. 화면에는 A1~B2만 나온다. |
| level_auto | 적응형 레벨. '잘 모르겠어요'면 켜고, 직접 고르면 끈다. |
| level_changed_at | 쿨다운 기준 |
| position | 언어 칩 순서 |

**capture_tokens**: 공유 확장 인증
`id, user_id, token_hash(sha256 hex, unique), label, created_at, last_used_at, revoked_at`. 원문(`pqc_…`)은 기기 App Group에만 있다.

### 입력·검토

**captures**: 입력 1건
| 칸 | 비고 |
| --- | --- |
| lang | 처음에는 보낸 순간의 지금 언어다. 분석(extract_v3부터)이 입력 언어를 알아내면 그 언어로 바뀐다. 학습 언어에 없으면 `user_languages`에 A1, 자동으로 추가한다. |
| source | `share_text`, `share_image`, `in_app_text`, `in_app_image`, `ask`, `llm_import`, `manual`(뜻 직접 추가), `deck`(기본 덱) |
| raw_text | 텍스트 입력은 300자 이하 |
| image_path | Storage `captures/{user_id}/{id}.jpg` (비공개, 10MB, jpeg·png·heic·webp). '인식 영역 다시 지정'을 하면 `{id}-r{시각}.jpg`로 바뀌고 원본은 지운다. |
| source_app | 공유한 앱. 알 때만 채운다. |
| status | `analyzing`, `done`, `failed`, `duplicate` |
| error | 실패 코드 (`llm_http_401`, `no_expressions`, `unsupported_language`, `llm_budget_exceeded`, `llm_user_budget_exceeded` 등) |
| model, prompt_version, llm_output | D8 |
| created_at, analyzed_at, reviewed_at, dismissed_at | 검토 목록 상태 |
| purged_at | 글과 분석 결과를 지운 시각. 이 값이 있으면 `raw_text`, `llm_output`은 비어 있다 |
| analysis_started_at | 마지막 분석 시작 시각. 기본 now()이고, 다시 시도나 영역 다시 지정 때 /analyze가 갱신한다. 2분 넘게 분석 중이면 멈춘 것으로 보는 기준이다. 분석마다의 표시로도 쓴다. 끝났을 때 값이 달라져 있으면 늦게 끝난 옛 분석이라 후보를 남기지 않는다. |

**candidates**: AI가 제안한 표현
| 칸 | 비고 |
| --- | --- |
| capture_id, position | |
| expression, base_form, norm_key | `norm_key`는 DB가 계산한다(generated). |
| kind, pos | kind는 `word`, `phrase`, `idiom` |
| recommended, is_easy | 추천 여부, 쉬운 단어(접힘) 여부. 제 난이도의 단어부터 추천하고, 그보다 쉬우면 접는다 |
| senses jsonb | `[{meaning, reading, cefr, grammar, tip, in_context, matched_sense_id}]` |
| tags text[] | 추출이 제안한 기본 태그의 key. `{}`는 맞는 태그 없음, null은 제안 없음(MCP, 2026-12-26 이 칸이 생기기 전) |
| context_sentence, context_translation, context_truncated | 원문 속 문장 |
| origin | `ai`, `manual`(5-4) |
| state | `pending`, `saved`, `discarded` |
| edited | 뜻을 고쳤는지 (H2) |
| quiz_seed | 안 쓴다. 다음 정리 때 지운다. |

### 학습 데이터

**expressions**
`id, user_id, lang, text, base_form, norm_key, match_key, kana_key, kind, created_at, updated_at, deleted_at, auto_tagged_at`
- `auto_tagged_at`: 자동 태그를 끝낸 때. null인 표현만 AI가 태그를 고른다. 덱 표현과 2026-12-26 태그 기능 전에 저장한 표현은 처음부터 채워져 있다.

유일 인덱스는 `(user_id, lang, norm_key) where deleted_at is null`이다.
- `match_key`: 표기만 다른 표현을 찾을 때 쓴다. `norm_key`에서 하이픈, 스페인어·프랑스어 정관사, 영어 `one's` 자리의 차이를 없앤 것이다. 영어 관사와 부정관사(`a few`, `un poco`), 영어 `re-`(`re-sign`)는 뜻이 달라져서 그대로 둔다.
- `kana_key`: 가나로만 적은 일본어 표현의 히라가나. 나머지는 null이다.
- 유일하지는 않다. 이 규칙 전에 둘로 저장된 표현은 그대로 있다.

**tags**: 기본 태그 7개와 사용자가 만든 태그
`id, user_id, key, name, position, created_at`
- 기본 태그는 `user_id`가 null이고 `key`가 있다: `daily` 회화, `travel` 여행, `work` 업무·학업, `media` 콘텐츠·미디어, `news` 뉴스·시사, `slang` 슬랭·줄임말, `deck` 기본 덱. 모두 같은 행을 쓰고 고치거나 지울 수 없다. 화면 이름은 앱 `i18n/ko/tags.ts`에 있고, `name`은 이름이 겹치는지 볼 때 쓴다.
- 사용자 태그는 한 사람 30개, 이름 20자까지다. 기본 태그나 다른 내 태그와 이름이 같을 수 없다(대소문자 무시).

**expression_tags**: 표현에 붙은 태그. PK `(expression_id, tag_id)`
`expression_id, tag_id, user_id, source(ai·user·deck), created_at`
- 새 표현의 기본 태그는 추출(`extract`)과 직접 입력(`define`)이 제안하고, 검토에서 고친 대로 저장할 때 붙는다. 자동 저장이면 제안 그대로 붙는다. 제안이 없으면 새 문장을 만드는 호출(`quiz_items`)이 표현마다 한 번 고른다. 주제는 하나까지, 슬랭이면 `slang`도 붙는다. 애매하면 붙이지 않는다. 사용자가 뗀 태그를 다시 붙이지 않는다.
- 이미 있던 표현을 다시 저장하면 직접 붙인 태그만 더하고, 떼지 않는다. 검토 화면은 이미 저장한 표현인지 알려 주지 않는다.
- 덱 표현에는 `deck`(기본 덱)과 `deck_cards.tags`에 정해 둔 태그가 붙는다. 덱 주제가 곧 태그는 아니다.
- `deck`은 자동으로만 붙고 뗄 수만 있다. 그 표현을 다른 글에서 다시 저장하면(contexts의 source가 `deck`·`manual`이 아니면) 트리거 `contexts_untag_deck`이 뗀다.
- 태그를 지우면 붙은 줄만 지워지고 표현은 남는다.

**senses**
| 칸 | 비고 |
| --- | --- |
| expression_id | |
| meaning | 뜻 풀이 (모국어) |
| pos, cefr_level | |
| grammar jsonb | 언어별 키, 아래 표 참고 |
| reading | ja는 히라가나, zh는 성조 병음. 그 밖에는 null |
| tip | 쓰임 팁. 없으면 null. 9-4 편집에서 사용자가 고칠 수 있다. |
| created_by | `ai`, `user`, `deck`(기본 덱) |
| deleted_at | 9-4 편집의 '이 뜻 삭제'. 찍으면 뜻, 읽기, 팁은 비워진다 |

**contexts**: 저장할 때마다 1행
`id, sense_id, user_id, sentence, translation, is_truncated, source, capture_id, source_app, saved_at`
- 원문에서 쓰이지 않은 '다른 뜻'은 `sentence = null`이다. 출처를 남기려고 행은 만든다.
- 잘린 문장(`is_truncated`)이면 저장 문맥 문제(b·d)를 만들지 않는다.
- 문장이 표현 그 자체면(문장을 통째로 저장) `sentence`를 비워 둔다. 글과의 연결(`capture_id`)은 남는다.

**cards**: 뜻마다 1장 (ts-fsrs 5.4)
`id, sense_id(unique), user_id, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state(0 New, 1 Learning, 2 Review, 3 Relearning), last_review, created_at`. 인덱스는 `(user_id, due)`.

**quiz_items**: 출제되는 문제
| 칸 | 비고 |
| --- | --- |
| type | `flashcard`(a), `cloze_saved`(b), `cloze_ai`(c), `compose_saved`(d), `compose_ai`(e) |
| context_id | b·d일 때 |
| prompt jsonb | 문장, 빈칸 위치, 힌트, 플래시카드 예문(`example`), cloze_ai의 순서(`n`). 빈칸 문제에는 문장 번역 `translation`이 있어 퀴즈 빈칸 아래에 보조로 보여 준다. cloze_ai는 처음부터 있었고, cloze_saved는 12/17 이후 만든 문제에만 있다. 번역에서 정답에 해당하는 자리는 `translation_marks`(`[[시작, 끝], …]`, 번역 문자열의 인덱스)에 있고 앱이 굵게 보여 준다. 문장을 만들 때 같이 넣고(`quiz_items_v10`), 없으면 굵은 곳 없이 나온다. 일본어 빈칸 문제와 플래시카드에는 요미가나 `furigana`(`[{text, reading?}]`, 이어 붙이면 화면의 문장)가 있을 수 있다. 문장을 만들 때 같이 넣고, 없으면 앱이 버튼을 숨긴다. |
| accepted_answers | 규칙 채점 정답 후보. ja·zh는 읽기도 넣는다. |
| model_answer | 작문 모범 답안. 저장한 문장 작문(d)은 원문이 모범 답안이라, 앱은 제출 전에 그 번역만 보여 준다. 두 작문 모두 써야 할 표현은 앱이 힌트로 숨기고, 힌트를 열고 맞히면 `/grade`가 Good 대신 Hard로 기록한다. |
| status | `ready`, `used`, `retired`. `retired`는 다시 내지 않는다: 낼 수 없는 빈칸(정답이 또 보이거나 낱말 가운데), 뜻을 고치기 전의 AI 문제(트리거 `senses_meaning_changed`). AI 작문(e)은 한 번 쓰면 `used`. AI 빈칸(c)은 뜻마다 5개를 돌려 쓰므로 계속 `ready`다. |

출제 순서(`pick_quiz_item`)
- New는 플래시카드, Learning·Relearning은 저장한 문장 빈칸이다.
- Review에서 `stability`가 7일보다 작으면 저장한 문장으로 빈칸과 작문을 번갈아 낸다. 7일 이상이면(`card_is_familiar`) AI가 만든 새 문장을 덜 최근에 낸 것부터 돌아가며 낸다. 새 문장 빈칸 두 번에 새 작문 한 번이다.
- 틀리면 `stability`가 떨어져서 저장한 문장으로 돌아간다.
- 저장한 문장이 없는 뜻은 처음에 새 문장 중 첫 번째만 쓴다.

**deck_cards**: 기본 덱 내용. 언어 5개 × 레벨 A1~B2 × 덱 4개, 30개 이상씩. 30개를 넘는 것(지금은 스페인어 B2)은 뒤에 두고, 한 번에 30개까지만 추가되므로 다시 추가할 때 나온다
- `topic`: `daily`, `travel`, `work`, `media`. `general`(주제 없는 덱)과 `exam`은 2026-12-26에 지웠다.
- `tags`: 표현에 붙일 기본 태그의 key. 주제와 상관없이 표현마다 정하고, 애매하면 비운다. 한 언어의 주제 덱끼리는 표현이 겹치지 않는다.

`lang, level, topic, position`(PK), `expression, meaning, pos, kind, reading, grammar, sentences(6개), compose`
- 일본어 `sentences`에는 `furigana`(빈칸 문장)와 첫 문장의 `furigana_full`(채운 문장)이 있다. `add_deck`이 문제의 `prompt.furigana`로 옮긴다.
- `sentences[].translation_marks`는 번역에서 정답에 해당하는 자리다. `add_deck`이 빈칸 문제의 `prompt.translation_marks`로 옮긴다. json에는 번역 안에 `**`로 적는다.
- 첫 문장은 저장한 문장 자리에, 나머지 5개는 새 문장 문제로 들어간다.
- 앱은 직접 읽지 못하고 `list_topic_decks`, `add_deck`으로만 쓴다.
- 단어를 고칠 때는 `supabase/decks/`의 txt와 json을 고치고(기준은 `supabase/decks/GUIDE.md`) `build-decks.ts`로 새 마이그레이션을 만든다. 이미 추가한 사용자의 표현은 바뀌지 않는다.

**quiz_sessions**
`id, user_id, local_date, mode, started_at, completed_at, seen_count, composed_count, correct_count`

앱이 넣는 `local_date`는 서버의 오늘과 하루 넘게 다르면 서버 날짜로 바뀐다(트리거 `quiz_session_date`).
`mode`는 `today`(하루 덱, 기본)나 `extra`(추가 학습)

**review_logs**: 문제 하나 풀 때마다 1행
| 칸 | 비고 |
| --- | --- |
| card_id, quiz_item_id, session_id | 재저장이면 quiz_item과 session이 없다. |
| rating | FSRS 1~4. 정답은 Good 3, 오답은 Again 1. 뜻이 같은 다른 말로 맞힌 빈칸과 힌트를 보고 맞힌 작문은 Hard 2. 플래시카드의 다시·어려움·쉬움은 1·2·3 |
| is_correct | 플래시카드와 AI가 채점하지 못한 작문은 null. 그런 작문은 어려움(2)으로 기록한다 |
| judged_by | `rule`, `llm`, `self`, `resave` |
| judge_status | `pending`, `done` |
| answer_text | D9 |
| feedback | 작문 AI 피드백 |
| fsrs_log | 이전 상태. 되돌리기와 재계산에 쓴다. |
| latency_ms, created_at | |
| request_id | 앱이 문제를 낼 때마다 붙이는 번호. 사용자 안에서 하나뿐이고, 옛 앱과 재저장은 null |
| result | `/grade`가 앱에 돌려준 값. 같은 `request_id`로 다시 오면 이것을 돌려준다 |

### 기록·운영

**events**: `id(bigint), user_id, name, props jsonb, client_ts, created_at`. 이벤트 목록은 §6에 있다. 앱은 `name`(64자), `props`(2,000바이트), `client_ts`만 넣을 수 있다. 하루에 한 사람 1,000개, 전체 20,000개까지다(트리거 `events_daily_limit`). 서버와 DB 함수가 남기는 것은 막지 않는다.

**install_events**: `id(bigint), install_id, user_id, name, props jsonb, client_ts, created_at`. 계정이 생기기 전(온보딩) 로그다. `install_id`는 앱이 설치마다 만든 임의의 값이고, 계정이 생기면 `user_id`가 채워진다. service_role만 읽고, 쓰기는 `log_install_events` RPC로만 한다. 설치마다 300행, 하루에 전체 20,000행까지다.

**invite_requests**: `id(bigint), email(unique), consented_at, invited_at, created_at`. 안내 웹페이지(`apps/site`)에서 받은 iPhone 초대 신청이다. service_role만 읽고, 쓰기는 `request_invite` RPC로만 한다. 하루에 전체 300개까지다. 초대한 뒤 `invited_at`을 채운다. 계정과 이어지지 않아 계정을 지워도 남는다. 테스트가 끝나면 표를 비운다.

**feedback**: `id(bigint), user_id, body, platform, app_version, email, consented_at, created_at`. 앱 설정의 '의견 보내기'와 안내 웹페이지의 문의(`/contact`)다. 1000자까지다. 한 시간 안에 같은 글을 다시 보내면 하나만 남는다. 관리자 웹 `/feedback`에서 본다.
- 앱에서 온 글: `user_id`가 있고 `email`은 없다. 하루에 한 사람 30개까지. 앱은 쓰기만 하고 읽지 못한다. 계정을 지우면 같이 지워진다.
- 웹에서 온 글: `user_id`가 없고 답장받을 `email`과 `consented_at`이 있다. `platform`은 `web`이다. 쓰기는 `send_inquiry` RPC로만 하고, 하루에 전체 200개까지다. 테스트가 끝나면 지운다.

**push_subscriptions**: `id(bigint), user_id, endpoint(unique), p256dh, auth, updated_at`. 임시 웹앱에서 알림을 켠 기기의 푸시 주소와 암호화 키다. Apple과 Google의 푸시 서버 주소만 받는다. 한 사람에 5대까지. 알림을 끄거나 로그아웃하면 지우고, 푸시 서버가 없는 주소라고 답하면(404, 410) `/push-send`가 지운다. service_role만 읽는다.

**push_queue**: `id(bigint), user_id, send_at, title, body, kind(expression·streak), copy, sent_at`. 보낼 알림이다. 계획은 기기가 `notify-plan.ts`로 만들어 `sync_push_plan`으로 올린다. 30분 넘게 늦은 것은 보내지 않고 지우며, 보낸 기록은 7일 뒤에 지운다. service_role만 읽는다.

**항목 삭제**: 앱이 `dismissed_at`이나 `deleted_at`을 찍으면 DB 트리거가 내용을 바로 지운다. 되돌릴 수 없다.
- 행, 점수, 날짜는 남긴다. 복습 기록까지 지우면 연속학습, 오늘 푼 문제 수, 자동 난이도, 하루 저장 한도, 지표가 틀어진다.
- 검토 목록의 글: 원문, 분석 결과, 앱 이름, 저장하지 않은 후보. 자동 저장된 표현은 저장 목록에서 따로 지운다.
- 표현과 뜻: 글자, 뜻, 읽기, 팁, 예문과 번역, 문제, 내 답과 피드백, 태그. 저장한 표현이 하나도 안 남은 글은 원문과 사진도 지운다.
- 사진 파일은 SQL로 지울 수 없어 앱이 `purged_photos()`로 받아 지운다(`lib/purged-photos.ts`). 실패하면 다음에 앱을 켤 때 다시 한다.
- 이 트리거가 생기기 전(2026-12-27)에 지운 것도 12/28에 한 번 정리했다.

**계정 삭제**: `/delete-account`가 `captures` 버킷의 이미지를 먼저 지우고 `auth.users`를 지운다. 나머지 표는 `on delete cascade`로 같이 지워지고, `llm_calls`만 `user_id`가 비워진 채 남는다. 사용자 데이터를 담는 표를 새로 만들면 `auth.users`에 cascade로 잇는다.

**llm_calls**: LLM 호출 1번에 1행. service_role만 접근한다.
`created_at, user_id(사용자가 삭제돼도 남김), fn(analyze·sense_match·grade·next_item·define·ask·other), model, effort, prompt_version, capture_id, review_log_id, input/output/cache_read/cache_write_tokens, latency_ms, ok, error_code, cost_usd`
- `cost_usd`는 트리거(`llm_calls_set_cost`)가 호출한 날의 가격표로 계산한다. 가격표에 없는 모델은 0이다.

**llm_prices**: PK `(model, effective_from)`, 단위는 USD/100만 토큰. 시드는 `claude-haiku-5-5` 입력 0.10, 출력 0.50(캐시 읽기 0.01, 쓰기 0.125)이고, 10만 토큰을 넘으면 0.50, 2.50이다. 표에 없는 모델은 가장 비싼 행의 가격으로 센다.

**app_settings**: `key, value jsonb`. `llm_daily_budget_usd`(2.0, 전체. 12/28에 1.0에서 올림), `llm_user_daily_budget_usd`(0.2, 한 사람), `usd_krw`, `adaptive_level`(수치). `user_daily_captures`(100, 글과 사진), `user_daily_photos`(30)는 한 사람이 하루에 보낼 수 있는 수다. 네 한도는 null이면 제한이 없고, 한 사람 한도는 `app_metadata.role`이 dev·admin이면 걸리지 않는다.

**llm_holds**: `id, user_id, amount_usd, created_at`. 부르는 중인 LLM 호출이 쓸 수 있는 가장 큰 금액이다. `llm_reserve`가 넣고, 호출이 끝나 `llm_calls`에 남기면 지운다. 그 사이 계정이 지워지면 `user_id`만 비우고, 끝난 호출도 주인 없이 남긴다. 5분이 지난 것은 세지 않는다. service_role만 접근한다.

### grammar 키

| 언어 | 키 |
| --- | --- |
| es 등 성이 있는 언어 (명사) | `gender`(`m`, `f`, `n`), `article`, `plural` |
| ja | `verb_class`(`godan`, `ichidan`, `irregular`), `adj_class`(`i`, `na`) |
| zh | `measure_word` |
| en | 보통 `{}` |

CHECK는 없다. 앱은 아는 키만 읽고, 성 표기는 `gender`만 본다.

---

## 3. 흐름별로 생기는 행

| 상황 | 생기는 행 |
| --- | --- |
| 공유 1번 | captures 1, 분석 뒤 candidates N |
| 새 표현 저장 | expressions 1. 뜻마다 senses, contexts, cards 1. quiz_items는 a·b·d를 바로, c·e는 백그라운드로 |
| 같은 표현, 새 뜻 | senses, contexts, cards +1. "새 뜻이 추가됐어요" |
| 같은 뜻 재저장 | contexts +1, 그 카드 Again, review_logs 1(`resave`). "이미 저장된 표현이에요" |
| 퀴즈 한 문제 | review_logs 1, cards 갱신, quiz_items.status 갱신 |
| LLM 호출 | llm_calls 1 |

### 뜻 매칭
1. 입력 문장에서 n-gram을 뽑는다. 띄어쓰기 언어는 1~4단어, ja·zh는 1~4글자, 최대 400개다. 이와 겹치는 기존 `norm_key`의 뜻 목록을 프롬프트에 넣는다.
2. Haiku가 뜻마다 `matched_sense_id`나 null을 준다. 애매하면 새 뜻으로 본다.
3. 활용형이라 1번에서 못 찾았는데 추출 뒤 `norm_key`가 겹치면, 그 후보만 low 호출로 다시 매칭한다.
4. 저장 직전(`confirm.ts`의 `matchOwnedSenses`)에 짝이 없는 뜻을 지금 목록과 글자로 한 번 더 비교한다. 직접 입력과, 검토를 기다리는 동안 다른 캡처에서 저장한 뜻을 잡는다. 뜻풀이를 쉼표·가운뎃점·쌍반점으로 나눠 하나라도 같으면 재저장으로 본다. 검토에서 고친 뜻은 전체가 같을 때만이다.
   글자로 못 찾았는데 이 글의 분석이 시작된 뒤에 같은 표현이 저장됐으면, 그 후보 뜻만 low 호출(`sense_match`)로 한 번 더 묻는다. AI가 답하지 못하면 새 뜻으로 저장한다. 직접 입력과 검토에서 고친 뜻은 묻지 않는다.
5. 이때 표기만 다른 표현도 함께 찾는다(`find_owned_senses`). `match_key`가 같으면 뜻이 달라도 먼저 저장한 표현 밑에 새 뜻으로 넣는다. 일본어 가나와 한자(`たべる`와 `食べる`)는 읽기와 뜻이 모두 같을 때만 재저장으로 본다. 기본 덱도 같은 기준으로 건너뛴다.

검토 화면에는 이미 있는 표현이라고 미리 알리지 않는다. 잊었는지 스스로 판단하게 하려는 것이고, 안내는 저장한 뒤에 한다.

---

## 4. RPC

| 함수 | 누가 | 하는 일 |
| --- | --- | --- |
| `apply_confirm(user, payload)` | service_role (`confirm_with_tags`) | 새 표현, 새 뜻, 재저장, 문제 생성, 후보 상태, 이벤트를 한 번에 처리한다. |
| `confirm_with_tags(user, payload)` | service_role (`/confirm`, `analyze`) | `apply_confirm`을 부르고 `items[].tags`를 같은 트랜잭션에서 붙인다. 지운 태그와 `deck`은 건너뛴다. |
| `apply_review(user, payload)` | service_role (`/grade`) | 카드 갱신, review_logs, 문제 사용 처리, 세션 집계. 세션이 있으면 그날 목표를 확인해 streak도 갱신한다(`mark_study_day`). 이미 있는 `request_id`면 아무것도 바꾸지 않고 처음 행의 id를 돌려준다. 그사이 지운 뜻이면 점수와 날짜만 남긴다. |
| `local_day_end(tz, date?)` | 아래 RPC들 | 그 시간대에서 오늘(또는 date)이 끝나는 시각. 카드는 상태와 상관없이 이 시각 전이 기한이면 오늘 낸다. 모르는 시간대면 서울로 본다 |
| `study_logs(user, date)` | `study_cards`, `study_goal` (RLS) | 그날 채점한 카드마다 끝냈는지, 하루 덱에서 풀었는지, 새 카드였는지, 마지막에 틀렸는지. '끝낸 카드'의 뜻은 여기서만 정한다 |
| `study_cards(user, date, lang)`, `study_goal(user, date)` | 아래 RPC들 (RLS) | 하루 덱의 기준. 끝낸 카드는 그날 채점 기록 중 플래시카드 '오늘 다시'가 아닌 것이 있는 카드(모든 언어), 풀 카드는 기한이 오늘 안이고 끝내지 않은 카드(지금 언어). 남은 문제 = min(목표 - 끝낸 카드, 풀 카드). 목표 달성은 끝낸 카드가 `quiz_size` 이상이거나, 풀 카드가 없고 한 장 이상 끝낸 것 |
| `today_status(date?)` | 앱 | 홈·결과·알림이 보는 값. `goal, done, remaining, fresh(남은 문제 중 새 카드), goal_met, overdue(덱에 못 넣은 것까지 합친 풀 카드), extra(추가 학습할 카드가 있는지)` |
| `quiz_cards(card_ids)` | `today_quiz`, `extra_quiz` (RLS) | 고른 카드를 그 순서대로 앱의 퀴즈 화면이 받는 모양으로. 카드마다 `pick_quiz_item`으로 문제를 하나 고르고, 문제가 없는 카드는 뺀다. `context`는 문제를 만든 문장이고, 그런 문장이 없는 문제(플래시카드, AI 문제)에는 가장 최근에 저장한 문장이다 |
| `today_quiz(limit, date?)` | 앱 | 하루 덱의 남은 문제. '오늘 다시'로 미룬 카드 → 기한 순 복습, 그 사이에 새 카드(목표의 20% 이상, 오늘 푼 새 카드는 뺀다). date는 기기 날짜이고 서버 날짜와 하루 넘게 다르면 쓰지 않는다. 카드마다 문제 1개. New는 플래시카드, Learning은 빈칸, Review는 빈칸과 작문을 번갈아 낸다. 플래시카드에는 예문에 나온 형태 `form`(寝る → 寝ます)이 붙고, 앱이 그 자리를 형광으로 칠한다. |
| `extra_quiz(limit, date?)` | 앱 | '추가 학습하기'. 오늘 틀린 카드 → 밀린 카드 → 기한이 안 된 카드 90%와 새 카드 10%(최소 1장). 모자라면 서로 채운다. 오늘 맞힌 카드는 뺀다. 문제 모양은 today_quiz와 같고, 채점도 같은 /grade로 해서 FSRS를 갱신한다. |
| `sentence_form(sense, sentence)` | 앱 (`today_quiz`, `extra_quiz`) | 뜻의 예문에 나온 형태. 그 문장으로 만든 빈칸 문제의 정답, 없으면 그 문장을 저장한 캡처에서 추출한 표현. 둘 다 없으면 null |
| `mark_study_day(user, date)` | service_role (`apply_review`, `complete_quiz_session`) | 그날 목표를 채웠으면 streak을 갱신한다. 이미 채운 날이거나 날짜가 뒤로 갔으면 그대로, 전날 채웠으면 +1, 아니면 1. 서버 날짜와 하루 넘게 다른 날짜는 받지 않는다. 홈은 어제도 오늘도 채우지 않았으면 0으로 보인다 |
| `complete_quiz_session(session)` | 앱 (definer) | 완료 시각, 이벤트, 레벨 평가를 맡는다. `solved_today`(오늘 끝낸 카드 수. 12/27 전에는 채점 횟수), `goal`, `goal_met`, `remaining`, `streak_days`, `evaluate_level` 결과를 돌려준다. |
| `purged_photos()` | 앱 (definer) | 글은 지웠는데 저장소에 남은 내 사진의 경로. 한 번에 100개까지 |
| `add_sense(expression, meaning, example, replacing)` | 앱 (definer) | 9-4 뜻 추가. 뜻풀이가 하나라도 겹치는 뜻이 이미 있으면 `sense_exists`로 거절한다. 곧 지울 뜻(`replacing`)과는 겹쳐도 된다. 카드와 플래시카드를 만들고, 예문이 있으면 contexts도 만든다. 이어서 앱이 `/sense-items`를 불러 예문 문제(b·d)와 AI 문제(c·e)를 만든다. |
| `evaluate_level(user, lang)` | service_role | 적응형 레벨을 한 단계 조정한다. 수치는 `plan.md` §7에 있다. |
| `create_capture_token(label)` | 앱 | 원문 토큰을 한 번만 돌려준다. 앱은 표에 바로 쓰지 못하고 이 함수로만 만든다. 하루 50개까지. |
| `llm_budget_status()` | service_role | 오늘(서울 기준) 지출과 상한 |
| `llm_reserve(user, model, input_tokens, output_tokens)` | service_role | LLM을 부르기 전에 예상 비용을 잡는다. 오늘(서울 기준) 쓴 돈과 잡아 둔 돈을 합쳐 전체나 한 사람 한도를 넘으면 `blocked`가 `total`이나 `user`다. AI 전송에 동의하지 않은 계정(`profiles.ai_consent_at`이 null)이면 `consent`다. 한 번에 하나씩 처리해서 동시에 불러도 넘지 않는다. `app_metadata.role`이 `admin`이나 `dev`면 한 사람 한도는 보지 않는다(`llm_limit_exempt`) |
| `list_topic_decks(lang, level)`, `add_deck(lang, level, topics?, skip_owned?)` | 앱 | 기본 덱 목록과 추가. topics가 없으면 모든 주제를, 있으면 고른 주제를 고정 순서로 번갈아 30개. 하나라도 없는 주제면 `deck_not_found`. 이미 있는 표현은 건너뛰고 채우지 않는다. `skip_owned`가 true면(기본 덱 화면) 아직 없는 표현으로만 30개까지 채운다. 카드는 하루 10개씩 나오게 `due`를 나눈다. |
| `save_tag(name, id?)` | 앱 (definer) | 태그를 만들거나(id 없음) 이름을 바꾼다. 오류는 `tag_exists`, `tag_limit`, `tag_name_invalid`, `tag_not_found` |
| `set_expression_tags(expression, tag_ids)` | 앱 (definer) | 표현의 태그를 목록대로 맞춘다. AI보다 먼저 부르면 AI는 붙이지 않는다. |
| `apply_auto_tags(user, items)` | service_role (새 문장 생성) | AI가 고른 기본 태그를 붙인다. `auto_tagged_at`이 null인 표현만 |
| `log_install_events(install_id, events)` | 앱 (로그인 전에도) | 계정 전 로그를 `install_events`에 남긴다. 한 번에 20개, 설치마다 300행까지. 정해진 이름과 props 칸만 받는다. 로그인한 상태로 부르면 그 설치의 주인 없는 행에 user_id를 채운다. |
| `request_invite(email, consent)` | 안내 웹페이지 (로그인 없이) | iPhone 초대 신청을 `invite_requests`에 남긴다. 이미 신청한 이메일이어도 응답이 같다. 오류는 `consent_required`, `invalid_email`, `daily_limit` |
| `send_inquiry(email, body, consent)` | 안내 웹페이지 (로그인 없이) | 문의를 `feedback`에 남긴다. 오류는 `consent_required`, `invalid_email`, `body_required`, `body_too_long`, `daily_limit` |
| `save_push_subscription(endpoint, p256dh, auth)`, `delete_push_subscription(endpoint)` | 웹앱 (definer) | 이 기기로 알림을 받는다, 그만 받는다. 마지막 기기를 지우면 보낼 알림도 지운다 |
| `sync_push_plan(items)` | 웹앱 (definer) | 아직 보내지 않은 알림을 모두 새 계획으로 바꾸고 넣은 수를 돌려준다. 40개까지. 지났거나 9일보다 먼 것은 뺀다. 오류는 `invalid_plan`, `plan_too_long` |
| `claim_push(limit)` | service_role (`/push-send`) | 시각이 된 알림을 집는다. 집으면 보낸 것으로 적어서 두 번 보내지 않는다 |
| `push_tick()` | pg_cron (5분마다) | 보낼 것이 있으면 Vault의 `push_send_url`, `push_send_secret`으로 `/push-send`를 부른다. 둘 중 하나라도 없으면 아무것도 하지 않는다 |
| `auth_email_taken(email)` | service_role (`/link-email`) | 그 이메일을 쓰는 계정이 이미 있는지 |
| `review_due(lang, limit)` | MCP (사용자 토큰) | 오늘 풀 카드(하루 덱과 같은 기준, 오늘 끝낸 카드는 뺀다)를 언어별로 준다. lang이 null이면 지금 언어다. 문제가 없는 카드도 주고, 언어별 기한 카드 수(`due_by_lang`)를 같이 준다. 채점이나 FSRS는 건드리지 않는다. `docs/mcp.md` |

RPC는 `user_id`를 인자로 받지 않고 부모 행에서 꺼내 쓴다. 앱이 부르는 RPC는 소유자가 `auth.uid()`인지 확인한다.

---

## 5. 보안·권한

- anon은 `log_install_events`(계정 전 로그 쓰기), `request_invite`(초대 신청), `send_inquiry`(문의) RPC만 부를 수 있다. 표는 읽지도 쓰지도 못한다. service_role(Edge Function)은 RLS를 우회한다.
- authenticated(앱)
  - 읽기: 자기 행 전부. llm 테이블, app_settings, feedback, push 테이블은 제외한다.
  - 쓰기: `profiles` update(streak, 마지막 학습일, 가입 시각은 빼고), `user_languages` 전부, `events(name, props, client_ts)` insert, `quiz_sessions` insert, `feedback(body, platform, app_version)` insert, 그리고 칸 단위 update인 `expressions(deleted_at)`, `senses(meaning, tip, deleted_at)`, `captures(reviewed_at, dismissed_at)`. `tags`는 내 태그 delete만
  - 나머지(카드, 채점, 뜻, 문맥, 문제, 후보 insert 등)는 Edge Function과 RPC로만 쓴다.
- `admin` 스키마 view는 service_role만 읽는다. 클라우드는 대시보드 Exposed schemas에 `admin`을 추가해야 한다.
- Storage `captures` 버킷은 비공개다. 경로의 첫 폴더가 user_id다. 앱은 읽기와 지우기만 하고, 올리기는 `/capture`가 한다.
- 삭제
  - 표현과 뜻은 `deleted_at`을 찍어 지운다. 내용은 트리거가 비운다.
  - 계정을 지우면 전부 cascade로 지워진다.
  - capture를 지우면 candidates도 같이 지워지고, `contexts.capture_id`만 null이 된다.

---

## 6. 이벤트

| 이름 | props | 쓰는 곳 |
| --- | --- | --- |
| `app_opened` | `from: notification·share·direct`, `cold`, `platform`, `copy`(누른 알림의 문구 번호) | 활성 사용자, H1. 앱을 켰을 때와 뒤로 갔다가 돌아왔을 때 남긴다. 12/28에 고치기 전 빌드는 더 많이 남겼다(iPhone은 제어 센터나 시스템 창이 떴다 사라져도, Android는 켤 때마다 한 번 더). 그래서 횟수는 고친 빌드와 바로 비교하지 않는다. 날마다 활동했는지만 보는 지표는 영향이 없다. Android는 사진 고르기나 권한 창에서 돌아온 것도 여전히 센다 |
| `onboarding_step` | `step, action(next·back·skip), lang?` | 온보딩 퍼널. 익명 계정을 온보딩 끝에 만들게 되면서 지금은 남기지 않는다. 12/17 이전 데이터만 있다. |
| `onboarding_completed` | `langs, levels, decks, topics, auto_save, quiz_size, notifications, daily_count` | 온보딩 끝에 한 번 |
| `share_opened`, `share_over_limit`, `share_cancelled` | | H1. iPhone은 확장이 모아 두었다가 앱을 열 때, Android는 그때 바로 보낸다. 12/27 전의 Android `share_opened`에는 문장 고르기와 직접 붙여넣기로 시작한 공유가 빠져 있고, `share_over_limit`은 없다. |
| `share_failed` | `code, status` | 공유를 보내지 못한 이유. 사진을 받지 못한 것도 여기에 남는다(`status: 0`) |
| `share_selection` | `sentences_total, sentences_selected, chars, edited` | 1-3 |
| `share_sent` | | H1. `/capture`가 서버에서 기록한다. |
| `review_confirmed` | `edited, manual_added` | H2 |
| `sense_edited` | `sense_id, where(review·detail), fields?` | H2 |
| `sense_deleted` | `sense_id` | 9-4 뜻 삭제 |
| `resave_detected` | | H4 |
| `quiz_completed` | `seen, composed, correct, first_today, solved_today, goal, goal_met` | H4 |
| `practice_completed` | `lang, tagged, retry, cards, known` | 카드 연습 한 세트를 끝낼 때마다. `retry`는 몰랐던 카드만 다시 본 세트라 아는 비율을 볼 때 뺀다. `known`은 처음 나왔을 때 바로 '알아요'를 누른 카드. 연습은 `review_logs`와 `quiz_sessions`에 남지 않아 학습일과 streak에 들어가지 않는다 |
| `deck_added` | `lang, level, topics, added` | 기본 덱 추가. topics가 `[]`면 고르지 않아서 모든 주제를 섞은 것(12/26 전에는 주제 없는 덱) |
| `setting_changed` | `key, from, to` | 알림, 설정 |
| `notification_scheduled` | `count` | 복습 알림을 새로 예약할 때마다. 앱을 열 때도 다시 예약해서 횟수가 많다 |
| `level_changed` | `lang, from, to, reason(auto·manual)` | 적응형 레벨 |

계정이 생기기 전에는 `events`에 쓸 수 없어서 `install_events`에 남긴다(§2). 이름은 `install_opened`, `onboarding_view`(`step, index`. 12/23에 `topics` 단계가 3번으로 들어가 뒤 번호가 밀렸고, 12/27에 회원가입(`account`)이 1번으로 옮겨져 다시 밀렸으니 `step`으로 비교한다), `account_submit`(`mode, result`), `onboarding_done`(`account`)이고, 모두 `platform`이 붙는다. 개발 빌드는 `dev: true`가 붙는다.

---

## 7. 관리자 view (`admin` 스키마, 날짜는 Asia/Seoul)

아래 view는 `excluded_users`에 든 사용자를 통계에서 뺀다. 개발 계정(이메일이 있는 계정 중 설정에서 이메일을 연결한 사용자는 뺀다, `app_settings.stats_exclude_dev` 기본 true)과 관리자가 고른 사용자(`stats_excluded_user_ids`), 배포할 때 도는 스모크 테스트의 익명 계정(`user_metadata.smoke`)이 여기에 든다.

빼지 않는 것도 있다. `llm_cost_daily`와 `daily_overview.llm_cost_usd`는 실제 지출이라 모두 센다. `users`, `user_timeline`은 모두 보여 주고 `users.excluded`에 이유를 적는다.

| view | 내용 |
| --- | --- |
| `excluded_users` | 통계에서 뺄 사용자와 이유(`dev`, `smoke`, `manual`) |
| `user_activity_days` | 사용자별로 활동한 날. 앱 열기, 공유 전송, 검토 확정, 퀴즈 완료, 캡처 중 하나가 있으면 활동으로 본다. |
| `daily_overview` | 최근 90일의 신규, DAU, WAU, 캡처, 실패, 확정, 퀴즈 완료, 비용. 신규는 계정 생성 수다. 12/17부터 계정은 온보딩을 끝낼 때 만들어서 '온보딩을 끝낸 사람'과 같다. |
| `retention_cohort` | 가입일 묶음별 D1·D3·D7 활동, q1·q3·q7 퀴즈 세션 완료(H4) |
| `installs`, `install_funnel` | 설치마다 처음 연 날, 마지막으로 본 온보딩 단계, 끝냈는지, 가입 방식(`email`·`anonymous`). 퍼널은 처음 연 날·단계별 설치 수(step_no 0 앱 열기, 1 회원가입, 2~7 온보딩 단계, 9 완료. 12/27 전 기록은 1부터 온보딩이고 회원가입이 끝에 있다). 개발 빌드는 뺀다. |
| `retention_weekly` | 가입한 주(월요일 시작) 묶음별 0주차부터의 활동 사용자(`active_users`), 퀴즈 완료 사용자(`quiz_users`)와 비율. 진행 중인 주는 `is_complete = false`다. |
| `onboarding_funnel` | 단계·행동별 수. onboarding_step을 남기지 않아서 12/17부터 새 데이터가 없다. 관리자 웹이 읽고 있어서 view는 남겨 둔다. |
| `share_funnel` | 공유 열기, 초과, 선택, 전송, 취소, 실패. 공유·알림으로 앱 열기. 1-3에서 고른 문장 수와 전체 문장 수 합, 직접 고침. 날짜는 `client_ts` 기준이다(서버가 7일 안에 받았을 때). 공유 시트 이벤트는 앱을 열 때 늦게 올라오기 때문이다. |
| `capture_stats`, `capture_latency_daily`, `analysis_errors` | 경로·언어별 결과와 분석 시간, 일별 전체 p50/p95, 실패 코드별 수. stuck은 마지막 분석 시작에서 2분 넘게 analyzing인 것이다. |
| `review_quality`, `sense_edits`, `saves_daily` | 저장, 버림, 대기, 고쳐서 저장, 직접 입력. 뜻 수정. 저장 문맥, 재저장, 새 뜻(AI, 직접) |
| `quiz_stats`, `card_states`, `quiz_sessions_daily` | 유형별 정답률, 풀이 시간, 채점 방식. FSRS 상태와 밀린 복습. 세션 시작, 완료, 완료한 사용자 |
| `notification_settings`, `setting_changes` | 알림 켬, 자동, 직접 시간, 받지 않을 시간, 건너뛰기. `setting_changed` 키별 횟수 |
| `content_levels`, `top_expressions`, `level_changes` | 레벨 대비 난이도, 인기 표현, 레벨 변경 |
| `llm_cost_daily` | 일·함수·모델·프롬프트 버전별 호출, 토큰, 비용, 지연 |
| `users`, `user_timeline` | 사용자 요약(`excluded` 포함), 이벤트와 캡처 타임라인 |

### 7.1 관리자 웹(별도 레포 `HYE0NU/PQRST_admin`)이 읽는 것

관리자 웹 쿼리는 이름을 문자열로 쓰고 타입 생성이 없다. 그래서 아래를 바꾸면 관리자 웹 빌드는 통과하고 화면을 열 때 깨진다. 아래 테이블과 view의 컬럼을 지우거나 이름을 바꾸는 마이그레이션은 관리자 레포를 먼저 고친 뒤 반영한다. 마이그레이션 SQL은 이 레포에만 둔다.

12/25에 관리자 웹을 다시 만들면서 `admin` view는 읽지 않게 됐다. 원본 테이블을 읽어 웹에서 계산한다. 열 목록은 관리자 레포 `src/lib/data.ts`에 모여 있다.

| 종류 | 이름 | 쓰는 화면 |
| --- | --- | --- |
| public 테이블 (secret 키) | `profiles`, `user_languages`, `events`, `contexts`, `senses`, `expressions`, `cards`, `review_logs` → `quiz_items`(type) | 가설, 사용자 |
| public 테이블 (secret 키) | `captures`, `candidates` | 로그, 사용자 |
| public 테이블 (secret 키) | `install_events`. `props.step`은 앱 `OnboardingFlow`의 단계 이름이다. 단계를 바꾸면 관리자 웹도 고친다 | 온보딩 |
| public 테이블 (secret 키) | `feedback` | 의견 |
| public 테이블 (secret 키) | `llm_calls` | 비용, 로그 |
| public 테이블 (secret 키) | `app_settings` (`usd_krw`, `llm_daily_budget_usd`, 통계 제외, `adaptive_level`, 관리자 웹만 쓰는 `admin_test_config`, `admin_user_labels`) | 설정, 가설 |
| Auth | 사용자 목록(이메일, `app_metadata`) | 사용자 |
| Storage | `captures` 버킷 (signed URL 5분) | 로그 상세 이미지 |

- `captures`, `candidates`, `contexts`의 글과 `captures` 버킷의 사진은 오류나 문의를 확인할 때만 연다. 품질을 보려고 읽는 것은 `profiles.quality_consent_at`이 있는 사람 것만 한다. 관리자 웹에는 아직 가리는 기능이 없어 팀 규칙으로 지킨다.
- `admin` view를 SQL이 아니라 API로 읽으려면 `admin` 스키마가 클라우드 대시보드 Exposed schemas에 들어 있어야 한다. 로컬은 `supabase/config` 설정으로 된다.

---

## 8. 다음 정리 때 지울 것

- `profiles.level`, `profiles.freeze_available`, `notification_settings.study_time`
- 전환기 트리거 `profiles_sync_user_language`. 앱이 `user_languages`에 직접 쓰게 된 뒤에 지운다.
- `candidates.quiz_seed`
- `today_quiz`의 옛 앱 호환용 `article`
- `notification_settings`의 v2 키 `auto_time`, `times`, `nudge_time`. v4부터 쓰지 않는다.
- `onboarding_step` 이벤트와 `admin.onboarding_funnel`. 관리자 웹에서 뺀 뒤에 지운다.
