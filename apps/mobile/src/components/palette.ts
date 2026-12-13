// 색 — 앱(components/ui.tsx)과 공유 시트(targets/share/ShareSheet.tsx)가 같이 쓴다. React Native를 import하지 않음
//   (palette.test.ts가 node로 바로 읽어서 대비를 검사 — 색을 바꾸면 `npm test`)
// 기준: 글자 4.5:1(bg·fill 위), 입력창·카드·칩 테두리 3:1(bg 위). divider는 장식이라 대상 아님 (plan.md §12-F)
// 다크는 iOS 시스템 다크 색 기준 (원칙 2 "OS 기본"). 라이트 hint·line은 Figma 색(#9e9e9e·#cccccc)이 기준 미달이라 진하게
export const LIGHT = {
  text: '#1a1a1a',
  sub: '#6b6b6b',
  hint: '#707070', // Figma #9e9e9e(2.7:1) → 카드(#f5f5f5) 위에서도 4.5:1
  line: '#949494', // Figma #cccccc(1.6:1) → 3:1
  divider: '#e6e6e6',
  fill: '#f5f5f5', // 카드·입력창 바탕
  fill2: '#f5f5f5', // 시트·팝업 안 카드 (라이트는 시트가 흰색이라 fill과 같음)
  sheet: '#ffffff', // 바텀시트·팝업 바탕
  fillPressed: '#ebebeb', // fill 카드를 누르는 동안 (불투명 — 뒤가 비치지 않게)
  bg: '#ffffff',
  inverse: '#1a1a1a',
  inverseText: '#ffffff',
  primary: '#1a1a1a', // 메인 버튼(학습 시작·저장·보내기) 바탕
  onPrimary: '#ffffff',
  disabledBg: '#ebebeb', // 비활성 메인 버튼 — 글자는 hint
  success: '#16a34a',
  successBg: '#f0fdf4',
  error: '#dc2626',
  errorBg: '#fef2f2',
  dim: 'rgba(0,0,0,0.35)',
  ghost: '#d9d9d9', // 빈 화면 큰 아이콘 (장식)
};
export type Colors = typeof LIGHT;

export const DARK: Colors = {
  text: '#f2f2f2',
  sub: '#b3b3b3',
  hint: '#959595', // 시트 안 카드(#2c2c2e) 위에서도 4.5:1
  line: '#636366',
  divider: '#38383a',
  fill: '#1c1c1e',
  fill2: '#2c2c2e',
  sheet: '#1c1c1e',
  fillPressed: '#3a3a3c',
  bg: '#000000',
  inverse: '#f2f2f2',
  inverseText: '#111111',
  primary: '#ffffff', // 다크에서는 순백 + 검정 글자로 대비 최대 (12/13 현우)
  onPrimary: '#000000',
  disabledBg: '#2c2c2e',
  success: '#22c55e',
  successBg: '#0f2a17',
  error: '#f87171',
  errorBg: '#3b1212',
  dim: 'rgba(0,0,0,0.6)',
  ghost: '#48484a',
};

/** 시트·팝업 안: 바탕은 sheet, 카드는 fill2 — 다크에서 시트와 그 안 카드가 같은 색이 되지 않게 */
export function inSheet(c: Colors): Colors {
  return { ...c, bg: c.sheet, fill: c.fill2 };
}

/** WCAG 상대 휘도 대비 */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
