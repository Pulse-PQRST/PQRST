# 사용자 웹(Expo web) 레거시

빌드·CI 대상이 아니다. 사용자 웹은 12/15에 배포를 멈췄고, 웹 전용 대체 코드는 12/17 팀 결정('[웹] 배포 중단한 웹 대체 코드')에 따라 여기로 옮겼다. Android를 iOS와 같은 UI로 맞추면서, 웹과 같이 쓰던 부품은 새로 만들었다.

| 파일 | 원래 위치 |
| --- | --- |
| `src/lib/app-opened.web.tsx` | `apps/mobile/src/lib/` |
| `src/lib/notifications.web.ts` | `apps/mobile/src/lib/`. 옛 알림 계획 `typicalTime`을 써서 지금 앱과 맞지 않는다. |
| `public/` | `apps/mobile/public/`. PWA manifest, 아이콘, index.html 템플릿 |

- `tsconfig.json`의 `exclude`로 타입 검사에서 빠진다. Metro가 import하지 않으니 번들에도 들어가지 않는다.
- 배포했던 웹 임시 버전 전체는 보관 레포 `HYE0NU/PQRST_web_legacy`에 있다.
- 웹을 다시 살리려면 위 파일을 원래 위치로 돌리고 `app.config.ts`에 `web` 설정을 되살린다. git 기록을 참고한다.
