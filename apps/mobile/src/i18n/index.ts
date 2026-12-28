// UI 문구 — 화면 코드에는 문구를 직접 쓰지 않고 t.<영역>.<키>로 꺼낸다
//   문구는 ko/<영역>.ts에 있다. 고칠 때는 거기만 고치면 된다
//   다른 언어를 더하려면 en/을 만들고 `export const en: Strings = { … }` — 키가 빠지면 tsc가 잡는다
//   언어는 앱이 시작할 때 한 번 정한다 (모듈 상수가 문구를 미리 읽어 두므로, 바꾸면 앱을 다시 켜야 함). 지금은 ko뿐
//   검사: node scripts/check-i18n.mjs — src/i18n 밖에 한국어 문구가 남았는지
//   줄바꿈: 문장이 끝난 자리는 \n, 문장 중간은 \u2028 (큰 글씨에서는 띄어쓰기가 된다 — lib/text-match의 softBreaks)
//   이 폴더는 node --test·iOS 공유 확장에서도 불러서, import에 .ts를 붙이고 RN·앱 모듈을 불러오지 않는다
import { ko } from './ko/index.ts';

export type Strings = typeof ko;

export const t: Strings = ko;
