// 기본 덱 화면 (app/decks.tsx)
export const decks = {
  title: (lang: string) => `${lang} 기본 덱`,
  sub: '자주 쓰는 단어와 숙어를 30개씩 모았어요.\n추가하면 하루 10개씩 새 카드로 나와요.',
  myLevel: '내 레벨',
  add: (n: number) => `${n}개 추가하기`,
  added: '추가했어요',
  addedToast: (n: number) => `표현 ${n}개를 추가했어요`,
  open: '기본 덱으로 시작하기',
  link: '기본 덱',
};
