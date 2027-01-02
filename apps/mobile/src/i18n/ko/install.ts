// 임시 웹앱을 iPhone 브라우저에서 열었을 때 (components/InstallGate.web.tsx)
export const install = {
  title: '홈 화면에 추가하고\u2028시작해 주세요',
  sub: '앱처럼 열리고, 로그인도 그대로 남아 있어요.',
  steps: [
    'Safari 아래쪽의 공유 버튼을 눌러 주세요. 안 보이면 ⋯ 안에 있어요',
    "목록을 내려 '홈 화면에 추가'를 눌러 주세요",
    "오른쪽 위 '추가'를 눌러 주세요",
    '홈 화면의 Pullin 아이콘으로 다시 열고 가입해 주세요',
  ],
  /** 카카오톡이나 다른 앱 안에서 열었을 때 */
  safariTitle: 'Safari에서\u2028열어 주세요',
  safariSub: '여기서는 홈 화면에 추가할 수 없어요.',
  openSafari: 'Safari로 열기',
  copy: '주소 복사',
  copied: '복사했어요. Safari에 붙여넣어 주세요',
  skip: '그냥 여기서 쓰기',
};
