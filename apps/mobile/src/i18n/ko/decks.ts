// 기본 덱 화면 (app/decks.tsx)
export const decks = {
  title: (lang: string) => `${lang} 기본 덱`,
  sub: '추가하면 하루 문제 개수에 맞춰\u2028조금씩 새 카드로 나와요',
  level: '난이도',
  topic: '주제',
  add: (n: number) => `${n}개 추가하기`,
  added: '추가했어요',
  /** 뱃지 아래 한 줄. 고른 주제가 없으면 모든 주제를 섞는다 */
  picked: '고른 주제에서 아직 없는 표현을 추가해요',
  none: '주제를 고르지 않으면 여러 주제에서 골고루 추가해요',
  pickedAllAdded: '모두 추가했어요. 다른 난이도나 주제를 골라 보세요.',
  noneAllAdded: '모두 추가했어요. 다른 난이도를 골라 보세요.',
  addedToast: (n: number) => `표현 ${n}개를 추가했어요`,
  /** 이 화면의 버튼 위 */
  addFailed: '추가하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  /** 온보딩에서 못 넣었을 때 홈에서 한 번 (deck-notice) */
  failedToast: (langs: string) => `${langs} 기본 덱을 추가하지 못했어요.\n저장 목록에서 다시 추가할 수 있어요.`,
  /** 홈 버튼. 저장한 표현이 하나도 없을 때 */
  open: '기본 덱으로 시작하기',
  /** 홈 버튼. 이미 학습하던 사람에게 더 풀 카드가 없을 때 */
  openMore: '기본 덱 추가하기',
  link: '기본 덱',
};
