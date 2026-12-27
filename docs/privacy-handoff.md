# 개인정보 작업 인계

2026-12-27, #125까지 머지된 상태 기준. 동의 문구 초안은 `privacy-consent.md`, 사람이 정할 것은 `questions/docs-privacy-consent.md`에 있다.

## 정한 것 (12/27)

- 동의는 가입할 때 한 화면에서 모두 받고 '전체 동의'를 둔다.
- 앱에서 지운 글, 표현, 계정은 서버에서도 **바로** 지운다. 7일 복구 기간은 두지 않는다.
- 품질 개선을 위해 팀원이 글과 사진을 보는 것은 **선택 동의**다. 필수로 넣으면 동의를 강제하는 것이 되어 법 위반이 될 수 있다.
- 지표(저장·복습 횟수, 리텐션)와 오류·문의 확인은 처리 안내에 적고, 선택 동의와 상관없이 한다.
- #125 전에 지웠지만 서버에 내용이 남은 데이터는 공개 전에 한 번 정리한다.
- Supabase는 무료 요금제라 자동 백업이 없다.

## 이미 된 것

- 회원가입 화면의 항목별 체크, '전체 동의', 만 14세 확인. 이미 가입한 사람은 빠진 것만 한 번 본다
- AI 전송에 동의하지 않은 계정은 서버에서도 AI를 부르지 않는다
- 지운 글·사진·표현·뜻의 내용을 바로 지움. 복습 점수와 날짜는 남긴다
- 계정 즉시 삭제
- 설정에서 동의한 내용과 날짜 다시 보기

## 남은 일

### A. 동의 문구 (`i18n/ko/consent.ts`)
`feat/quality-consent` 브랜치에 구현했다. 아직 머지 전이다.
- [x] 제목은 널리 쓰는 '개인정보 수집 및 이용에 동의합니다'를 그대로 둔다
- [x] 이용 목적의 '서비스 개선'을 '이용 통계'로 바꾼다. 원문을 보고 품질을 높이는 것은 선택 동의로 옮긴다
- [x] 국외 이전 항목에 빠진 것을 넣는다: 받는 곳 연락처, 처리하는 나라, 보내는 시기와 방법, 정책 위반 때의 보관 기간(내용 최대 2년, 분류 점수 최대 7년), 거부하는 방법. 연락처, 나라·시기·방법, 거부 방법은 법 제28조의8 제2항이 요구한다
- [x] 문구가 달라지므로 이미 동의한 계정은 `privacy_consent_at`, `ai_consent_at`을 null로 되돌려 다시 받는다

### B. 선택 동의 (앱, DB)
같은 브랜치에 구현했다. 칸 이름은 `profiles.quality_consent_at`이다.
- [x] 선택 동의 시각을 저장할 칸을 `profiles`에 더한다. `schema.md`도 같은 PR에서 고친다
- [x] `lib/consent.ts`의 `CONSENTS`는 모두 필수로 본다. 선택 항목이 없어도 `hasConsented`가 참이 되게 나누고, 화면에 '[선택]'을 표시한다
- [x] 설정의 '개인정보 처리 동의'에서 켜고 끈다

### C. 관리자 웹 (별도 레포 `HYE0NU/PQRST_admin`)
- [ ] 선택 동의를 하지 않은 사람의 글, 사진, 퀴즈 답은 기본으로 가린다. 오류나 문의를 확인할 때만 연다
- [ ] B와 같이 나가야 한다. B만 먼저 나가면 동의하지 않은 사람의 글이 계속 보인다

### D. 처리방침 (`apps/oauth-consent/public/privacy.html`)
- [x] "팀은 오류를 확인하고 분석 품질을 높이기 위해 … 볼 수 있습니다"를 고친다. 품질을 위한 열람은 선택 동의한 사람 것만이라고 적는다
- [x] 국외 이전 근거(별도 동의, 법 제28조의8 제1항 제1호)를 적는다. 시행령 제31조가 요구한다
- [x] Anthropic: 저장은 미국, 처리는 미국·유럽·아시아·호주의 일부 국가. 연락처 privacy@anthropic.com. 보관 기간은 A와 같게
- [ ] 관리자 웹 범위: 이메일, 저장한 글과 사진, 학습 기록, 앱 사용 기록, 의견(`schema.md` §7.1 기준)
- [x] 백업 문장을 "자동 백업을 하지 않습니다"로 바꾼다
- [x] 파기 방법과 법정대리인의 권리를 짧게 넣는다
- [ ] 아래 '팀이 채울 빈칸'을 채운다

### E. 옛 데이터 정리 (나중에)
- [ ] #125 전에 지운 글과 표현의 내용을 서버에서 지운다. 하기로 정했지만 **되돌릴 수 없으니 실행 직전에 지울 개수를 보이고 다시 확인받는다**

### F. 공개
1. 학교 담당 부서나 교수님께 동의 문구와 처리방침을 보여 준다
2. A~E를 끝낸다
3. `apps/oauth-consent/README.md` 순서로 Vercel에 배포한다
4. `apps/mobile/src/lib/legal.ts`의 `PRIVACY_URL`에 주소를 넣고 앱을 다시 빌드한다

문구와 처리방침은 실제 동작과 같아야 한다.

## 팀이 채울 빈칸

GitHub에서 파일을 열고 연필 버튼으로 고치면 된다. 【 】까지 지우고 내용만 남긴다. 줄 번호는 12/27 `main` 기준이라 조금 밀릴 수 있다. 그때는 `【`로 찾는다.

| 채울 것 | 파일과 위치 |
| --- | --- |
| 시행일 | [`apps/oauth-consent/public/privacy.html`](https://github.com/Pulse-PQRST/PQRST/blob/main/apps/oauth-consent/public/privacy.html?plain=1#L14) 14번째 줄 |
| 가입하지 않고 나간 사람의 기록 보관 기간(제안: 1년) | [같은 파일](https://github.com/Pulse-PQRST/PQRST/blob/main/apps/oauth-consent/public/privacy.html?plain=1#L69) 69번째 줄 |
| 개인정보 보호책임자(이름이나 부서명) | [같은 파일](https://github.com/Pulse-PQRST/PQRST/blob/main/apps/oauth-consent/public/privacy.html?plain=1#L92) 92번째 줄 |
| 팀 공용 이메일 | [같은 파일](https://github.com/Pulse-PQRST/PQRST/blob/main/apps/oauth-consent/public/privacy.html?plain=1#L93) 93번째 줄 |
| 처리방침 주소. 배포한 다음에 넣는다 | [`apps/mobile/src/lib/legal.ts`](https://github.com/Pulse-PQRST/PQRST/blob/main/apps/mobile/src/lib/legal.ts#L4) 4번째 줄의 `null`을 `'https://…/privacy'`로 |

- 67번째 줄의 【 】는 E를 끝낸 뒤에 지운다. 41, 70번째 줄은 `feat/quality-consent`에서 채웠다. 57번째 줄(관리자 웹 범위)은 Vercel 서버 위치를 확인한 뒤 채운다.
- 【 】가 하나라도 남아 있으면 처리방침 페이지는 배포에서 저절로 빠진다.

## 스토어 규칙

- App Store: 스토어 정보와 앱 안에 처리방침 링크가 필요하다. TestFlight 외부 테스트에도 필수라는 근거는 찾지 못했다. App Store Connect 화면에서 확인한다.
- Play 스토어: 처리방침 링크와 함께, 계정 삭제를 요청하는 웹 페이지 주소도 필요하다. APK를 직접 나눠 줄 때도 적용되는지는 확인하지 못했다.
