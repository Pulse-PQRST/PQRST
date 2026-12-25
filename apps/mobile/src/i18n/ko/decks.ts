// 기본 덱 화면 (app/decks.tsx)
export const decks = {
  title: (lang: string) => `${lang} 기본 덱`,
  sub: '추가하면 하루 10개씩 새 카드로 나와요',
  level: '난이도',
  topic: '주제',
  /** 주제 이름 (온보딩도 같이 쓴다) */
  topics: { daily: '일상 회화', travel: '여행', work: '업무·학업', media: '미디어', exam: '시험' },
  add: (n: number) => `${n}개 추가하기`,
  added: '추가했어요',
  /** 뱃지 아래 한 줄. 고른 주제가 없으면 주제 없는 덱(general)을 넣는다 */
  picked: '고른 주제에서 아직 없는 표현을 추가해요',
  none: '주제를 고르지 않으면 자주 쓰는 표현을 추가해요',
  pickedAllAdded: '모두 추가했어요. 다른 난이도나 주제를 골라 보세요',
  noneAllAdded: '자주 쓰는 표현은 모두 추가했어요. 주제를 골라 보세요',
  addedToast: (n: number) => `표현 ${n}개를 추가했어요`,
  /** 온보딩에서 못 넣었을 때 홈에서 한 번 (deck-notice) */
  failedToast: (langs: string) => `${langs} 기본 덱을 추가하지 못했어요.\n저장 목록에서 다시 추가할 수 있어요`,
  open: '기본 덱으로 시작하기',
  link: '기본 덱',
};
