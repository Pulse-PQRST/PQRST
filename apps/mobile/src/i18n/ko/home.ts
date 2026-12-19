// 홈 탭 (app/(tabs)/index.tsx) — 학습 언어 칩 · 연속 · 오늘의 퀴즈 · 앱에서 바로 저장 · 최근 저장
export const home = {
  /** 우상단 학습 언어 버튼 — 화면 읽기 */
  changeLang: (label: string) => `학습 언어 ${label} 바꾸기`,
  langSheetTitle: '학습 언어',
  langSheetCaption: '학습 언어 추가·삭제는 설정에서 할 수 있어요',

  /** 연속 학습 카드 */
  streakDays: (n: number) => `연속 ${n}일`,
  studiedToday: '오늘 학습 완료!',
  keepGoing: '오늘도 이어가요',

  /** 오늘의 퀴즈 카드 */
  quiz: {
    title: '오늘의 퀴즈',
    breakdown: (review: number, fresh: number) => `복습 ${review} · 새 카드 ${fresh}`,
    /** 저장한 표현이 하나도 없는 처음 쓰는 사람 */
    firstTitle: '표현을 저장하면 퀴즈가 생겨요',
    howToSave: '저장하는 법 보기',
    doneTitle: '오늘 퀴즈 끝!',
    restTitle: '오늘은 쉬어요',
    emptyCaption: '복습할 표현이 생기면 여기에 보여요',
    /** 오늘 문제가 없을 때 기한 전 카드로 더 풀기 */
    extra: '추가 학습하기',
    start: '학습 시작',
    review: '검토할 표현',
    /** 검토할 표현이 있을 때 — ●는 배지 */
    reviewWithCount: (n: number) => `검토할 표현 ${n} ●`,
  },

  /** 학습 시작 전 검토 안내 (설정 '학습 전 검토 안내') */
  reviewFirst: {
    title: (n: number) => `검토할 표현이 ${n}개 남았어요`,
    body: '먼저 골라 저장하면 오늘 퀴즈에 같이 나와요.',
    go: '검토하러 가기',
    skip: '바로 학습하기',
  },

  /** 최근 저장 */
  recent: {
    title: '최근 저장',
    seeAll: '전체 보기 →',
    emptyTitle: '아직 저장한 표현이 없어요',
    emptyCaption: '다른 앱에서 문장을 공유하면 여기에 쌓여요',
  },


  /** 앱에서 바로 저장 (QuickAdd) */
  quickAdd: {
    title: '앱에서 바로 저장',
    pickedImage: '고른 사진',
    removeImage: '사진 빼기',
    imageHint: '사진은 통째로 분석해요. 보내기를 눌러 주세요',
    placeholder: '문장을 붙여넣으세요',
    addImage: '사진 추가',
    sendImage: '사진 보내기',
  },
};
