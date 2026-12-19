# OAuth 동의 페이지

Claude가 PQRST MCP 서버(`supabase/functions/mcp`)에 연결할 때 사용자가 로그인하고 허용하는 페이지다. Supabase Auth OAuth 2.1 서버가 `site_url + /oauth/consent?authorization_id=…`로 보낸다. 설계는 `docs/mcp.md`에 있다.

- 정적 파일뿐이다: `public/`(HTML·CSS·JS). supabase-js는 esm.sh에서 불러온다.
- `node build.mjs`가 `dist/`를 만들고, 환경변수로 `config.js`를 쓴다.
  - `SUPABASE_URL`: `https://<ref>.supabase.co`
  - `SUPABASE_PUBLISHABLE_KEY`: `sb_publishable_…` (공개 키. secret 키를 넣으면 빌드가 멈춘다)
- 로그인은 이메일·비밀번호만 된다. 익명 계정은 앱 설정에서 이메일을 먼저 연결해야 한다.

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
