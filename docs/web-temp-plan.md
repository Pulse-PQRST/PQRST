# 임시 웹앱 계획 (iPhone 테스터)

2027-01-03 팀 결정: **TestFlight 배포가 끝나기 전까지 임시 Vercel 웹앱으로 돌아간다.** 12/17의 "웹은 배포하지 않는다"를 대신한다. TestFlight 외부 심사를 기다리는 중이고 발표는 1/9(토) 14시다.

## 지금까지

- [x] 웹앱, 단축어 연결 화면
- [x] 웹푸시 코드. 서버 설정 전까지 알림 켜기는 숨겨 둔다
- [x] 확인용 배포: https://pullin-web.vercel.app (`develop`, 테스터에게는 아직 보내지 않는다)
- [ ] 아래 '남은 일'

## 남은 일 (차례대로)

### 1. iPhone에서 (앱 담당)

지금 서버로 바로 할 수 있다.

1. Safari로 https://pullin-web.vercel.app 을 열고 공유 → '홈 화면에 추가'. 홈 화면 아이콘으로 다시 열어 가입한다.
2. 앱을 완전히 껐다 켜서 로그인이 남아 있는지 본다.
3. 글을 저장하고, 검토하고, 오늘의 학습을 끝까지 푼다. 키보드가 입력칸을 가리는지, 마스코트가 버벅이는지 본다.
4. 설정 → 단축어 연결에서 연결 키를 만들고 복사한다.
5. 아래 '단축어 만들기'대로 단축어를 만든다. Safari에서 고른 글, 스크린샷, 카메라 사진, 300자 넘는 글, 틀린 키를 하나씩 공유해 본다.
6. 키 칸을 비운 단축어를 iCloud 링크로 공유한다. 다른 iPhone에서 받아 키를 묻는지, 칸이 비어 있는지 본다.
7. 그 링크를 Vercel 환경 변수 `EXPO_PUBLIC_SHORTCUT_URL`에 넣고 다시 배포한다. 그러면 '단축어 받기' 버튼, 온보딩 끝의 연결 단계, 홈의 연결 카드가 나온다.
8. 새로 가입해 연결 단계를 끝까지 해 본다. 예시 문장을 길게 눌러 공유할 수 있는지, 저장하고 돌아오면 '연결됐어요'가 나오는지, 단축어 앱에 다녀와도 화면이 그대로인지 본다.

### 2. `develop` → `main` (앱 담당)

머지하면 CI가 DB와 함수를 운영 서버에 올린다. `main`의 CI에서 deploy까지 성공했는지 본다. 비밀 값을 넣기 전에는 알림이 나가지 않는다.

### 3. Supabase 프로젝트를 가진 팀원이 할 일

`main`에 올라간 다음에 한다. 비밀 값은 레포, PR, 메신저에 남기지 않는다.

1. 레포에서 `node supabase/scripts/push-keys.mjs`를 돌린다. 비밀 값 두 개와 공개 값 하나가 나온다.
2. Supabase 대시보드 → Edge Functions → Secrets에 `VAPID_KEY`(중괄호까지 한 줄 그대로)와 `PUSH_SEND_SECRET`을 넣는다.
3. SQL Editor에서 아래를 한 번 실행한다. 둘째 줄에는 2번의 `PUSH_SEND_SECRET`과 같은 값을 넣는다.
   ```sql
   select vault.create_secret('https://ckddkgjnajlcccfidyok.supabase.co/functions/v1/push-send', 'push_send_url');
   select vault.create_secret('<PUSH_SEND_SECRET>', 'push_send_secret');
   ```
4. 공개 값 `EXPO_PUBLIC_VAPID_KEY`를 앱 담당에게 보낸다. 이것만 보내도 된다.
5. 개인정보처리방침이 바뀌었다. `apps/oauth-consent`를 다시 배포한다.

### 4. 알림 켜기 (앱 담당)

1. Vercel 환경 변수에 `EXPO_PUBLIC_VAPID_KEY`를 넣고 `main`에서 다시 배포한다. 온보딩의 알림 단계와 설정의 알림이 나타난다.
2. iPhone 홈 화면 앱에서 설정 → 복습 알림을 켠다. 앱을 닫아 두고 알림이 오는지, 누르면 퀴즈가 열리는지 본다.
3. 오지 않으면 SQL Editor에서 `select status_code, content from net._http_response order by id desc limit 5;`를 본다. 401이면 두 곳의 비밀 값이 다르고, 503이면 함수에 비밀 값이 없다.

### 5. 테스터에게 (팀)

**안내 페이지를 가진 팀원이 할 일** (`apps/site`, 고치고 다시 배포)

1. 'iPhone에서 시작하기' 버튼을 더한다. 주소는 https://pullin-web.vercel.app.
2. 홈 화면에 추가하고 **그 아이콘으로 다시 여는 것까지** 자세히 설명한다. 가입은 그 뒤에 한다.
3. 단축어는 "가입하면 앱에서 연결해요" 한 줄과, 공유해서 저장하는 모습(짧은 영상이나 사진 한 장)만 보여 준다. 단축어 링크는 두지 않는다. 키는 가입해야 생겨서 먼저 받으면 키 칸에서 막힌다.
4. '잘 안 될 때'를 넣는다: 공유 목록에 'Pullin에 저장'이 안 보일 때, 키를 다시 넣을 때, 처음 실행할 때 뜨는 허용 창. 글과 캡처는 1번(iPhone 확인)에서 단축어를 만들며 본 것으로 쓴다.

그다음 iPhone 테스터에게 안내한다.

## 정한 것

| | |
| --- | --- |
| 대상 | iPhone 테스터만. Android는 공유와 알림이 되는 APK를 그대로 쓴다 |
| 첫 배포에 넣는 것 | 웹앱, 단축어, 웹푸시를 같이 |
| 주소 | 새 Vercel 프로젝트. `pullin-web.vercel.app`이 비어 있으면 그것으로. 안내 페이지 `pullin-app.vercel.app`은 그대로 두고 버튼만 더한다 |
| 배포하는 브랜치 | `main` |
| 단축어로 저장 | "저장했어요"만 띄운다. 고르는 것은 웹앱의 '검토할 표현'에서. '자동 저장'을 켠 사람은 지금처럼 바로 저장된다 |
| TestFlight가 열리면 | 웹은 새로 받지 않는다. 쓰던 사람은 테스트가 끝날 때까지 그대로 쓴다 |

주소는 배포한 뒤에 바꾸지 않는다. 바꾸면 홈 화면에 다시 추가하고, 로그인과 알림 허용도 다시 해야 한다.

## 테스터가 하는 일

1. `pullin-app.vercel.app`에서 'iPhone에서 시작하기'를 눌러 Safari로 웹앱을 연다.
2. 공유 → '홈 화면에 추가'를 하고, **홈 화면 아이콘으로 다시 연다.** 가입은 그 뒤에 한다. 홈 화면 앱과 Safari는 로그인을 따로 저장한다.
3. 가입하고, 알림 단계에서 허용한다.
4. '단축어 연결' 화면에서 연결 키를 복사하고 단축어를 추가한다. 추가할 때 묻는 칸에 키를 붙여넣는다.
5. 다른 앱에서 글이나 사진을 공유 → 'Pullin에 저장'을 누른다.

## 1. 웹앱

- `legacy/web/public`을 `apps/mobile/public`으로 돌리고, 이름(Pullin), 아이콘(먹색 따옴표), 탭 막대 색을 지금 앱에 맞춘다.
- `app.config.ts`의 `web`과 `vercel.json`을 되살린다(`bf8ccb7`에 있다). CI의 웹 번들 단계도 되살린다.
- `app-opened.web.tsx`는 되살리고, `notifications.web.ts`는 새로 쓴다. 탭 막대는 `(tabs)/_layout.web.tsx`에 따로 그린다.
- iPhone Safari에서 열면 로그인 대신 '홈 화면에 추가' 안내가 나온다(`InstallGate.web.tsx`). 카카오톡 안에서 열면 Safari로 여는 버튼이 나온다.
- 저장하는 법(`SaveGuide.tsx`)은 웹에서 공유 안내를 숨긴다. 그 자리에 단축어 안내를 넣는다.
- 진동은 없다. 공유 시트에도 나오지 않는다.

## 2. 단축어

서버는 바꾸지 않는다. `/capture`가 이미 `apikey`와 `X-Capture-Token`만으로 글과 사진을 받는다(iOS 공유 확장과 같은 길).

### 웹앱에 넣을 것
- 설정 → '단축어 연결': 연결 키 만들기와 복사, 단축어 받기(iCloud 링크), 연결 끊기.
- 키는 `create_capture_token('ios-shortcut')`으로 만든다. 원문은 그 기기에만 두고, 끊을 때 `revoke_capture_token`을 부른다.
- 온보딩 끝(튜토리얼 다음)에 연결 단계가 있다: 키 복사 → 단축어 받기 → 예시 문장 저장. 저장이 들어오면 '연결됐어요'가 나온다. 건너뛴 사람에게는 홈에 작은 카드가 남는다. 둘 다 `EXPO_PUBLIC_SHORTCUT_URL`이 있고 iPhone일 때만 보인다.
- 로그아웃하면 키도 끊는다. 다른 계정으로 로그인했는데 글이 전 계정으로 가면 안 된다.

### 단축어 만들기 (iPhone에서 한 번)
주소는 `https://ckddkgjnajlcccfidyok.supabase.co/functions/v1/capture`, `apikey`는 `apps/mobile/.env.example`의 `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`다. 이름은 웹앱의 안내와 같게 **Pullin에 저장**으로 한다.

1. 공유 시트에서 보기를 켜고, 받는 종류는 텍스트와 이미지만.
2. 텍스트 동작 하나에 연결 키를 둔다. 이 칸을 **가져오기 질문**으로 지정한다("Pullin에서 복사한 연결 키를 붙여넣어 주세요").
3. 이미지면: JPEG로 바꾸고 긴 변을 1600px로 줄인 뒤, `URL 콘텐츠 가져오기`로 POST, 본문은 양식. `source=share_image`, `image=파일`.
4. 글이면: 같은 동작으로 POST, 본문은 JSON. `source=share_text`, `text=입력`.
5. 헤더는 둘 다 `apikey`(publishable 키, 공개해도 되는 값)와 `X-Capture-Token`(연결 키).
6. 응답의 `error`로 알림을 나눈다.

| `error` | 알림 |
| --- | --- |
| 없음 | 저장했어요 |
| `text_too_long` | 300자까지만 저장할 수 있어요 |
| `invalid_capture_token`, `missing_capture_token` | 연결 키를 다시 넣어 주세요 |
| `onboarding_required` | Pullin에서 처음 설정을 마쳐 주세요 |
| `daily_limit` | 오늘은 더 저장할 수 없어요 |
| 그 밖 | 저장하지 못했어요. 다시 해 주세요 |

**나누는 단축어의 키 칸은 반드시 비워 둔다.** 연결 키가 있으면 그 계정에 글을 보낼 수 있다. 링크를 보내기 전에 다른 iPhone에서 받아 비어 있는지 본다.

단축어로 웹앱을 여는 방법은 쓰지 않는다. 홈 화면 앱이 아니라 Safari가 열려 로그인이 안 된 것처럼 보인다.

## 3. 웹푸시

iOS 16.4부터, 홈 화면에 추가한 웹앱에서만 온다. 허용은 버튼을 눌렀을 때만 물을 수 있다([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)).

지금 앱은 열 때마다 `notify-plan.ts`로 7일치를 계산해 기기에 예약한다. 웹은 **같은 계산 결과를 서버에 올리고**, 서버는 시간이 된 것만 보낸다. 문구, 방해 금지, 연속학습 규칙을 서버에 또 만들지 않는다.

| 새로 만드는 것 | 내용 |
| --- | --- |
| `push_subscriptions` | 사용자, 구독 주소, 암호화 키. 본인 것만 쓰고 지운다. 계정을 지우면 같이 지워진다 |
| `push_queue` | 사용자, 보낼 시각, 제목, 본문, 종류, 문구 이름, 보낸 시각 |
| RPC `sync_push_plan` | 그 사람의 아직 안 보낸 것을 모두 지우고 새로 넣는다. 한 번에 40개까지, 글 길이 제한 |
| Edge Function `push-send` | 시간이 된 것을 집어 보낸다. 30분 넘게 늦은 것은 버린다. 사라진 구독(404, 410)은 지운다 |
| 정기 실행 | `pg_cron`과 `pg_net`으로 5분마다([Supabase](https://supabase.com/docs/guides/functions/schedule-functions)). 이 레포에서는 처음 쓴다 |
| 비밀 값 | `VAPID_KEY`, `PUSH_SEND_SECRET`. 레포에 넣지 않고 Supabase에만 둔다 |
| 서비스 워커 | 알림을 띄우고, 누르면 `/quiz`를 연다. 어떤 문구였는지 `app_opened`에 남긴다 |

- 구독 주소는 사용자가 보낸 값이다. 서버가 아무 곳에나 요청하지 않게 Apple과 Google의 푸시 주소만 받는다.
- 오늘 목표를 채우면 웹앱이 다시 계산해 올려서 남은 오늘 알림이 사라진다.
- 몇 분 늦게 올 수 있다. 밤 알림(22:55)은 방해 금지가 시작하기 전에 도착하는지 본다.
- 온보딩의 알림 단계와 설정의 알림 묶음은 `EXPO_PUBLIC_VAPID_KEY`가 있을 때만 보인다.
- 개인정보처리방침과 동의 화면에 구독 주소를 더했다.
- 한 번 집은 알림은 보내기에 실패해도 다시 보내지 않는다. 두 번 울리는 것보다 낫다.

## 순서

| 언제 | 할 일 | 끝난 기준 |
| --- | --- | --- |
| 1/3~4 | 단축어 시험 (iPhone, 지금 서버로) | 글과 사진이 '검토할 표현'에 나온다. 받을 때 키를 묻는다 |
| 1/4 | 웹앱, 단축어 연결 화면 | 로컬 웹에서 가입 → 저장 → 검토 → 퀴즈 |
| 1/4~5 | 웹푸시 | 로컬에서 구독, 예약, 보내기 테스트 통과 |
| 1/5 | `develop` → `main`, 비밀 값, Vercel 배포 | iPhone에서 앱을 닫아 두고 알림을 받는다 |
| 1/5~6 | 테스터에게 안내 | |

작업은 PR 셋으로 나눈다: 웹앱, 단축어 연결, 웹푸시. 첫 배포는 셋이 다 된 다음이다. 웹푸시가 1/5까지 안 되면 먼저 배포할지 그때 다시 정한다.

### 배포 전에 iPhone에서 볼 것
- [ ] 홈 화면 추가, 껐다 켜도 로그인 유지
- [ ] 저장, 검토, 빈칸, 작문, 카드 (키보드가 입력칸을 가리지 않는지)
- [ ] 마스코트: 튜토리얼, 홈, 결과 화면이 버벅이지 않는지
- [ ] 단축어: Safari에서 고른 글, 스크린샷, HEIC 사진, 300자 넘는 글, 틀린 키
- [ ] 알림: 앱을 닫은 채 받기, 누르면 퀴즈, 목표를 채우면 멈춤, 로그아웃하면 안 옴

## Vercel

조직 레포라 무료 계정에서는 GitHub 연결이 막힐 수 있어, 안내 페이지처럼 `main`을 받은 PC에서 CLI로 올린다. 환경 변수는 `EXPO_PUBLIC_SUPABASE_URL`과 `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`다. 둘 다 앱에 들어가는 공개 값이다. 프로젝트는 `pullin-web`이고 두 값은 넣어 두었다. 레포 맨 위가 아니라 `apps/mobile`에서 올린다.

```bash
cd apps/mobile
npx vercel link --project pullin-web      # 처음 한 번
npx vercel env add EXPO_PUBLIC_VAPID_KEY production   # 값이 생겼을 때
npx vercel deploy --prod
```

`vercel link`가 만드는 `.env.local`은 지운다. 로컬 앱 설정과 섞인다.

## TestFlight가 열리면

1. 안내 페이지의 버튼을 TestFlight로 바꾼다. 웹앱의 회원가입은 숨기고 로그인은 둔다.
2. 웹에서 넘어오는 사람은 같은 계정으로 로그인하면 기록이 이어진다. 알림이 두 번 오지 않게 웹 알림을 끄라고 안내한다.
3. 테스트가 끝나면 Vercel 프로젝트와 정기 실행을 내리고, 구독과 예약 표를 지운다.

지표는 iPhone 웹과 Android 앱을 나눠 본다. 저장하는 방법과 알림이 달라서 그대로 합쳐 비교하기 어렵다.
