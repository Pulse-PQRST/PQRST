# 안내 웹페이지

Pullin’의 설치 방법과 사용 방법을 알리는 정적 페이지다. 메인 `/`, 설치 방법 `/install`, 사용 방법 `/guide`, 문의 `/contact`가 있다. 설계는 `docs/superpowers/specs/2026-12-31-site-design.md`에 있다.

- `public/`이 페이지, `partials/`가 여러 페이지에 같이 들어가는 조각이다. `node build.mjs`가 둘을 합쳐 `dist/`를 만든다.
- 영상은 `apps/mobile/assets/onboarding/*_dark*.webp`를 복사한 것이다. 앱의 영상을 바꾸면 여기도 바꾼다.
- 동의 문구는 처리방침(`apps/oauth-consent/public/privacy.html`)과 내용이 같아야 한다.

| 환경변수 | 필수 | 값 |
| --- | --- | --- |
| `SUPABASE_URL` | O | `https://<ref>.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | O | `sb_publishable_…` (공개 키) |
| `APK_URL` | | APK 파일 주소. 없으면 Android 버튼이 '준비 중'으로 보인다 |
| `PRIVACY_URL` | | 개인정보처리방침 주소. 없으면 링크가 빠진다 |

## 배포 (Vercel CLI)
`request_invite`와 `send_inquiry`가 클라우드 DB에 있어야 신청과 문의가 된다. `main`에 머지해 마이그레이션이 올라간 다음에 배포한다.

```sh
cd apps/site
npx vercel link                              # 새 프로젝트 만들기
npx vercel env add SUPABASE_URL production
npx vercel env add SUPABASE_PUBLISHABLE_KEY production
npx vercel env add PRIVACY_URL production     # https://pqrst-consent.vercel.app/privacy
npx vercel --prod
```

페이지를 고쳤을 때도 `npx vercel --prod`로 올린다.

### APK
GitHub Releases에 올린다. `APK_URL`은 최신 릴리스의 `pullin.apk`를 가리키는 `https://github.com/Pulse-PQRST/PQRST/releases/latest/download/pullin.apk`다. 새 버전은 릴리스만 올리면 되고 사이트는 다시 배포하지 않는다.

```sh
gh release create v0.1.1 pullin.apk --target <빌드한 커밋> --title "Pullin’ 0.1.1 (Android)" --latest
```

- 파일 이름은 꼭 `pullin.apk`로 한다. APK가 없는 릴리스를 최신으로 올리면 링크가 끊긴다.
- 같은 키로 서명하고 `versionCode`를 올려야 기존 앱 위에 업데이트된다.

공개 주소는 https://pullin-app.vercel.app 이다.

## 문의 처리
관리자 웹의 '의견'에 앱에서 온 의견과 함께 나온다. 웹에서 온 문의에는 답장받을 이메일이 있다. 답장은 메일로 직접 보낸다. 새 문의가 와도 알림은 없다.

## 초대 신청 처리
베타 심사를 통과하기 전이라 내부 테스트로 한 명씩 초대한다(`docs/plan.md` §9). App Store Connect 초대는 계정 소유자, 관리자, 앱 관리자만 보낼 수 있다.

1. Supabase 대시보드의 Table Editor에서 `invite_requests`를 열고 `invited_at`이 빈 행을 본다.
2. App Store Connect의 사용자 및 액세스에서 그 이메일을 초대한다. 역할은 Marketing, 앱은 Pullin’만 고른다. 이름 칸은 신청 때 받지 않으니 `Pullin Tester`처럼 적는다.
3. 그 행의 `invited_at`에 초대한 시각을 넣는다. 3일 안에 수락하지 않으면 만료되니 다시 보낸다.
4. 수락하면 TestFlight 내부 테스트 그룹에 넣는다. 그러면 TestFlight 초대 메일이 간다.

추가할 수 있는 사용자는 개인 계정이면 50명까지다. 삭제를 요청받으면 표의 행을 지우고 App Store Connect 사용자에서도 뺀다. 테스트가 끝나면 둘 다 비운다.

## 로컬에서 보기
```sh
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_PUBLISHABLE_KEY=sb_publishable_... node build.mjs
npx serve dist
```
