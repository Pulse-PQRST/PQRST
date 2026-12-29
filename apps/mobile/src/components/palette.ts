// 색 — 앱(components/ui.tsx)과 공유 시트(targets/share/ShareSheet.tsx)가 같이 쓴다. React Native를 import하지 않음
//   (palette.test.ts가 node로 바로 읽어서 대비를 검사 — 색을 바꾸면 `npm test`)
// 기준: 글자 4.5:1(bg·fill 위), 입력창·카드·칩 테두리 3:1(bg 위). divider는 장식이라 대상 아님
// 먹 & 레몬 (12/26): 펜(먹색)은 내가 하는 일 — 공유한 문장의 밑줄, 버튼, 체크. 형광(레몬)은 AI가 찾아 준 표현에만
//   예외는 홈의 연속 일수 하나 (12/29, streakPen). 오늘 목표를 채운 날만 글자 아래쪽에 긋는다
//   회색은 살짝 따뜻하게. 다크는 형광을 그대로 두고 펜만 밝게 바꾼다
export const LIGHT = {
  pen: '#1a1a1a', // 밑줄
  highlight: '#ffe14a', // 형광 — 문장 속 표현에만. 버튼·배지에는 쓰지 않는다
  streakPen: '#ffe14a', // 홈 연속 일수 아래쪽 형광펜. 글자색은 그대로(text)
  highlightAlt: '#ffe14b', // 형광 조각을 나눌 때만 (Marked.tsx). 눈으로는 같은 색
  onHighlight: '#1a1a1a',
  text: '#1a1a1a',
  sub: '#5f5f5b',
  hint: '#6b6b66',
  line: '#8a8a85',
  divider: '#e6e6e1',
  fill: '#f5f5f2', // 카드·입력창 바탕
  fill2: '#f5f5f2', // 시트·팝업 안 카드 (라이트는 시트가 흰색이라 fill과 같음)
  sheet: '#ffffff', // 바텀시트·팝업 바탕
  fillPressed: '#ebebe7', // fill 카드를 누르는 동안 (불투명 — 뒤가 비치지 않게)
  bg: '#ffffff',
  inverse: '#1a1a1a',
  inverseText: '#ffffff',
  primary: '#1a1a1a', // 메인 버튼(학습 시작·저장·보내기) 바탕
  onPrimary: '#ffffff',
  disabledBg: '#ebebe7', // 비활성 메인 버튼 — 글자는 hint
  success: '#15803d',
  successBg: '#effaf1',
  error: '#c81e1e',
  errorBg: '#fdf0f0',
  dim: 'rgba(0,0,0,0.35)',
  ghost: '#d9d9d4', // 빈 화면 큰 아이콘 (장식)
};
export type Colors = typeof LIGHT;

export const DARK: Colors = {
  pen: '#f4f4ef',
  highlight: '#ffe14a',
  streakPen: '#a68900', // 흰 글자가 읽히게 어둡게
  highlightAlt: '#ffe14b',
  onHighlight: '#1a1a1a',
  text: '#f4f4ef',
  sub: '#b8b8b0',
  hint: '#9a9a92', // 시트 안 카드(fill2) 위에서도 4.5:1
  line: '#6e6e67',
  divider: '#383833',
  fill: '#232320',
  fill2: '#2e2e2a',
  sheet: '#1c1c19',
  fillPressed: '#3b3b36',
  bg: '#121210',
  inverse: '#f4f4ef',
  inverseText: '#1a1a1a',
  primary: '#f4f4ef',
  onPrimary: '#1a1a1a',
  disabledBg: '#2e2e2a',
  success: '#4ade80',
  successBg: '#12291a',
  error: '#f98080',
  errorBg: '#371717',
  dim: 'rgba(0,0,0,0.6)',
  ghost: '#4a4a45',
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
