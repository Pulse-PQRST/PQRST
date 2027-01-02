// 임시 웹앱을 iPhone에서 어떻게 열었는지 (docs/web-temp-plan.md)
//   홈 화면에 추가한 앱과 Safari는 로그인을 따로 저장한다 → 가입하기 전에 홈 화면에 추가하게 한다
//   React Native를 import하지 않음 (iphone-web.test.ts가 node로 바로 읽음)

/**
 * ready: 그대로 쓰면 된다 (홈 화면에서 열었거나 iPhone이 아님)
 * safari: 홈 화면에 추가할 수 있다
 * kakao: 카카오톡 안의 브라우저. Safari로 여는 주소가 있다
 * other: 홈 화면에 추가할 수 없을 수 있는 다른 브라우저나 앱 안의 브라우저
 */
export type IphoneWeb = 'ready' | 'safari' | 'kakao' | 'other';

export const isIphone = (userAgent: string) => /iPhone|iPod/.test(userAgent);

export function iphoneWeb(userAgent: string, standalone: boolean): IphoneWeb {
  if (standalone || !isIphone(userAgent)) return 'ready';
  if (/KAKAOTALK/i.test(userAgent)) return 'kakao';
  // Chrome(CriOS) 같은 브라우저와 앱 안의 브라우저. 앱 안의 브라우저에는 'Safari/'가 없다
  if (!/Safari\//.test(userAgent) || /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|Whale|NAVER|Instagram|FBAN|FBAV|Line\//i.test(userAgent)) return 'other';
  return 'safari';
}

/** 카카오톡 안에서 이 주소로 가면 기본 브라우저(Safari)로 열린다 */
export const kakaoExternal = (url: string) => `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`;
