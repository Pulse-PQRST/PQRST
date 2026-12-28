# OAuth 동의 페이지, 개인정보처리방침

Claude가 Pullin’ MCP 서버(`supabase/functions/mcp`)에 연결할 때 사용자가 로그인하고 허용하는 페이지다. Supabase Auth OAuth 2.1 서버가 `site_url + /oauth/consent?authorization_id=…`로 보낸다. 설계는 `docs/mcp.md`에 있다.

- 정적 파일뿐이다: `public/`(HTML·CSS·JS). supabase-js는 `public/vendor/`에 받아 둔 고정 버전이다. 올릴 때는 npm 패키지의 `dist/umd/supabase.js`를 새 버전 이름으로 넣고 `index.html`의 주소를 바꾼다.
- `node build.mjs`가 `dist/`를 만들고, 환경변수로 `config.js`를 쓴다.
  - `SUPABASE_URL`: `https://<ref>.supabase.co`
  - `SUPABASE_PUBLISHABLE_KEY`: `sb_publishable_…` (공개 키. secret 키를 넣으면 빌드가 멈춘다)
- 로그인은 이메일·비밀번호만 된다. 익명 계정은 앱 설정에서 이메일을 먼저 연결해야 한다.

## 개인정보처리방침
`public/privacy.html`이 정본이고 `/privacy`로 열린다. 순서대로 한다.

1. 【 】를 모두 채운다. 하나라도 남아 있으면 `build.mjs`가 이 페이지를 배포에서 뺀다.
2. 아래 방법으로 배포한다.
3. 주소를 `apps/mobile/src/lib/legal.ts`의 `PRIVACY_URL`에 넣는다. 그러면 앱의 동의 화면과 설정에 링크가 나온다.

AI로 보내는 정보나 받는 곳이 바뀌면 이 페이지와 앱 문구(`i18n/ko/consent.ts`)를 고치고, 마이그레이션으로 `profiles.ai_consent_at`을 null로 되돌려 다시 동의를 받는다.

## 배포 (Vercel CLI)
레포가 조직 비공개 레포라 Vercel Hobby에서는 GitHub Import가 막힐 수 있다. 그래서 CLI로 이 폴더만 올린다. 빌드 설정은 `vercel.json`이 정한다.

```sh
cd apps/oauth-consent
npx vercel login
npx vercel link                              # 새 프로젝트 만들기만 (아직 배포 안 함)
npx vercel env add SUPABASE_URL production   # https://<ref>.supabase.co
npx vercel env add SUPABASE_PUBLISHABLE_KEY production   # sb_publishable_…
npx vercel --prod                            # 환경변수를 넣은 뒤 production 배포
```

배포 주소(예: `https://pqrst-consent.vercel.app`)를 열면 "잘못된 주소예요"가 보여야 정상이다(`authorization_id`가 없어서). 이 주소를 Supabase 대시보드 Authentication → URL Configuration의 Site URL로 넣는다. 페이지를 고치면 `npx vercel --prod`로 다시 올린다.

## 로컬에서 보기
```sh
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_PUBLISHABLE_KEY=sb_publishable_... node build.mjs
npx serve dist -l 3000   # /oauth/consent 대신 /index.html?authorization_id=… 로 열기
```
