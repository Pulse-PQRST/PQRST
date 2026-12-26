// 공유 받기 — Android 공유 화면(app/share.tsx)과 iOS 공유 확장(targets/share/ShareSheet.tsx)
export const share = {
  sentSub: '분석이 끝나면 홈에서 볼 수 있어요',
  pickTitle: '저장할 문장을 골라 주세요',
  pickSub: (max: number) => `${max}자까지 보낼 수 있어요. 눌러서 선택·해제`,
  /** 공유한 글이 10,000자를 넘을 때 */
  truncated: '글이 길어서 앞부분 10,000자만 가져왔어요.',
  imageTooLarge: '사진이 너무 커요.\n50MB 이하로 공유해 주세요.',
  shorten: ' · 줄여 주세요',
  editTitle: '보낼 문장을 고쳐 주세요',
  pasteTitle: '공유할 문장을 붙여넣어 주세요',
  inputPlaceholder: '문장',

  /** iOS 공유 확장 */
  ios: {
    picked: (n: number, max: number) => `선택 ${n}자 / ${max}`,
    sending: '보내는 중…',
    sentSub: '분석이 끝나면 앱에서 볼 수 있어요',
    pasteTitle: '공유할 문장을 붙여넣거나 입력해 주세요',
    maxHint: (max: number) => `${max}자 이하로 줄여 주세요 (1~2문장)`,
    openAppHint: '앱이 열리지 않으면\n홈 화면에서 PQRST를 직접 열어 주세요.',
    openApp: '앱 열기',
  },
};
