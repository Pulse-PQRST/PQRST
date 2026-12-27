# 개인정보 작업 인계

2026-12-27 기준. **문서만 썼고 코드는 하나도 고치지 않았다.** 동의서 초안은 `privacy-consent.md`, 사람이 정할 것은 `questions/docs-privacy-consent.md`에 있다.

## 정한 것 (12/27)

- 삭제는 **즉시 삭제**다. 7일 복구 기간은 두지 않는다. 표준 개인정보 보호지침의 파기 기한이 5일이고, 예약 삭제 작업도 따로 만들어야 해서다.
- 회원가입에 만 14세 확인 체크를 넣는다.
- 검토 목록에서 지운 글과 사진은 서버에서도 지운다.
- Supabase는 무료 요금제다. 자동 백업이 없으므로 처리방침에도 그렇게 적는다.
- EAS 연결은 계정이 준비된 뒤에 한다. iPhone과 Android를 모두 지원한다. 아래 작업은 EAS 없이 할 수 있다.

## 지금 상태

| 항목 | 상태 |
| --- | --- |
| 계정 삭제 | 이미 즉시 삭제다(`supabase/functions/delete-account`). 비용 기록 `llm_calls`만 `user_id`를 비우고 남는다. 고칠 것 없음 |
| 검토 목록 삭제 | `captures.dismissed_at`만 찍는다. 글과 사진이 서버에 남는다 |
| 저장 목록의 표현·뜻 삭제 | `deleted_at`만 찍는다. 서버에 남는다 |
| 만 14세 확인 | 없음 |
| 수집·이용 동의 | 없음. AI 전송 동의(`ai-consent.tsx`)만 있다 |
| 처리방침 | 초안에 【 】가 남아 있어 배포에서 빠진다. 앱의 `PRIVACY_URL`은 null이다 |

## 할 일

### A. 처리방침 `apps/oauth-consent/public/privacy.html`
- [ ] 국외 이전 근거(별도 동의, 법 제28조의8 제1항 제1호)를 적는다. 시행령 제31조가 요구한다
- [ ] Anthropic 국가: 저장은 미국, 처리는 미국·유럽·아시아·호주의 일부 국가. 연락처 privacy@anthropic.com
- [ ] Anthropic 보관 기간: 기본 30일, 정책 위반으로 분류되면 내용 최대 2년, 분류 점수 최대 7년
- [ ] 관리자 웹 범위: 이메일, 저장한 글과 사진, 학습 기록, 앱 사용 기록, 의견(`schema.md` §7.1 기준)
- [ ] 백업: "자동 백업을 하지 않습니다"
- [ ] 파기 절차와 방법, 법정대리인의 권리를 짧게 넣는다
- [ ] 4번의 "서버에는 계정을 삭제할 때까지 남습니다" 문장은 **C가 배포된 뒤에** "바로 지웁니다"로 바꾼다
- [ ] 보호책임자, 이메일, 시행일을 채운다

### B. 가입과 동의 (앱)
- [ ] 회원가입에 만 14세 확인과 수집·이용 동의 체크를 넣는다. 둘 다 체크해야 가입된다(`components/EmailPasswordForm.tsx`의 `signup`)
- [ ] 익명 계정에 이메일을 붙이는 `link`와 '가입 없이 시작하기'(`EXPO_PUBLIC_ALLOW_GUEST=1`)에서도 빠지지 않게 한다
- [ ] AI 동의 화면에 시기·방법, 연락처, 보관 기간, 거부 방법과 결과를 더한다(`app/ai-consent.tsx`, `i18n/ko/consent.ts`)
- [ ] 동의한 시각과 동의서 버전을 남긴다. 지금은 `profiles.ai_consent_at`뿐이라 마이그레이션이 필요하다. `schema.md`도 같은 PR에서 고친다
- [ ] 안내 내용이 늘었으므로 이미 동의한 계정도 `ai_consent_at`을 null로 되돌려 다시 동의를 받는다

### C. 즉시 삭제 (앱, 서버)
- [ ] 검토 목록에서 지우면 `captures` 행과 Storage 사진을 지운다. '되돌리기'가 사라진 뒤에 지우고, 지운 다음에는 되돌리기를 보이지 않는다(`components/review/use-dismiss.ts`)
- [ ] 저장 목록에서 지운 표현과 뜻도 행을 지운다(`lib/library.ts`의 `deleteExpression`, `deleteSense`)
- [ ] 이미 `dismissed_at`, `deleted_at`이 찍힌 옛 데이터를 한 번 지운다. **되돌릴 수 없으니 실행 전에 팀에 묻는다**

만들 때 조심할 것
- 앱은 지금 `captures`, `expressions`, `senses`를 칸 단위로 고칠 수만 있고 행을 지울 권한이 없다. 사진도 같이 지워야 하니 Edge Function 하나로 묶는 것이 낫다. 사진을 먼저 지우고 행을 지워야 실패해도 다시 할 수 있다.
- 하루 저장 한도(`capture_limit_reached`)는 `captures` 행을 센다. 행을 지우면 한도도 줄어서 지우고 다시 보내는 식으로 넘길 수 있다. 한도를 따로 세야 한다.
- 뜻을 지우면 `cards`, `review_logs`까지 cascade로 지워진다. North Star Metric, Key Result 3, 관리자 웹 수치가 줄어들 수 있다.
- 표현 편집은 저장이 중간에 실패하면 `restoreSense`로 지운 뜻을 되살린다. 행을 지우면 되살릴 수 없으니 삭제를 맨 마지막에 한다(`app/expression/[id]/edit.tsx`).
- 글을 지워도 거기서 이미 저장한 표현의 예문(`contexts`)은 남는다. `capture_id`가 비워져서 'N번 저장함' 숫자가 바뀔 수 있다.

### D. 공개
1. A의 빈칸을 모두 채운다
2. 학교 담당 부서나 교수님께 동의서와 처리방침을 보여 준다
3. B와 C를 배포한다
4. `apps/oauth-consent/README.md` 순서로 Vercel에 배포한다
5. `apps/mobile/src/lib/legal.ts`의 `PRIVACY_URL`에 주소를 넣고 앱을 다시 빌드한다

동의서와 처리방침은 실제 동작과 같아야 한다. C보다 먼저 공개하면 "바로 지웁니다"가 사실이 아니게 된다.

## 스토어 규칙

- App Store: 스토어 정보와 앱 안에 처리방침 링크가 필요하다. TestFlight 외부 테스트에도 필수라는 근거는 찾지 못했다. App Store Connect 화면에서 확인한다.
- Play 스토어: 처리방침 링크와 함께, 계정 삭제를 요청하는 웹 페이지 주소도 필요하다. APK를 직접 나눠 줄 때도 적용되는지는 확인하지 못했다.
