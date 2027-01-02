// 홈 탭 (app/(tabs)/index.tsx) — 학습 언어 칩 · 연속 · 오늘의 학습 · 앱에서 바로 저장 · 최근 저장
export const home = {
  /** 단축어 연결 카드 (임시 웹앱, 아직 연결하지 않은 사람만) */
  shortcut: {
    title: '다른 앱에서 바로 저장하기',
    sub: '단축어를 한 번만 연결하면 돼요',
  },

  /** 우상단 학습 언어 버튼 — 화면 읽기 */
  changeLang: (label: string) => `학습 언어 ${label} 바꾸기`,
  langSheetTitle: '학습 언어',
  langSheetCaption: '학습 언어 추가·삭제는 설정에서 할 수 있어요',

  /** 연속학습 카드. streakDays는 화면 읽기 */
  streakDays: (n: number) => `연속 ${n}일`,
  /** 카드에 보이는 '16일 연속'의 숫자 뒤. 숫자는 따로 크게 그린다 */
  streakUnit: '일',
  streakWord: '연속',
  /** 채운 날 카드 오른쪽. 앞에 체크가 붙는다 */
  metToday: '오늘 달성!',
  /** 화면 읽기. 오늘 연속이 이어졌을 때. 다른 언어에 문제가 남아 있을 수 있어 '학습 완료'라고 하지 않는다 */
  studiedToday: '오늘 연속학습 달성!',
  keepGoing: '오늘도 이어가요',
  /** 이어 온 날이 없을 때 (0일) */
  startStreak: '오늘 시작해 보세요',

  /** 오늘의 학습 카드 */
  quiz: {
    title: '오늘의 학습',
    breakdown: (review: number, fresh: number) => `복습\u00a0${review} · 새\u00a0카드\u00a0${fresh}`,
    /** 저장한 표현이 하나도 없는 처음 쓰는 사람 */
    firstTitle: '표현을 저장하면\u2028학습을 시작할 수 있어요',
    howToSave: '저장하는 법 보기',
    doneTitle: '오늘 학습 완료!',
    restTitle: '오늘 복습은 없어요',
    emptyCaption: '더 풀고 싶으면 추가로 학습할 수 있어요',
    /** 더 풀 카드가 없을 때 — 아래에 [기본 덱 추가하기] */
    noExtraCaption: '새 표현을 저장하거나 기본 덱을 추가해 보세요',
    /** 오늘 몇 문제 풀고 나왔을 때 */
    left: (n: number) => `${n}문제 남음`,
    resume: '이어서 학습',
    /** 오늘 남은 문제가 없을 때 더 풀기 */
    extra: '추가 학습하기',
    start: '학습 시작',
    review: '검토할 표현',
    /** 검토할 표현이 있을 때 — ●는 배지 */
    reviewWithCount: (n: number) => `검토할 표현 ${n} ●`,
    /** 화면 읽기용 — 기호를 뺀 이름 */
    reviewCountLabel: (n: number) => `검토할 표현 ${n}개`,
  },

  /** 학습 시작 전 검토 안내 (설정 '학습 전 검토 안내') */
  reviewFirst: {
    /** 지금 언어 것만 센다. 홈 버튼과 배지는 모든 언어라, 언어를 밝히지 않으면 숫자가 어긋나 보인다 */
    title: (n: number, lang: string) => `검토할 ${lang} 표현이 ${n}개 남았어요`,
    body: '먼저 저장된 단어를 확인할까요?',
    go: '검토하러 가기',
    skip: '바로 학습하기',
  },

  /** 최근 저장 */
  recent: {
    title: '최근 저장',
    seeAll: '전체 보기 →',
    emptyTitle: '아직 저장한 표현이 없어요',
    emptyCaption: '다른 앱에서 문장을 공유해 보세요',
  },


  /** 앱에서 바로 저장 (QuickAdd) */
  quickAdd: {
    title: '앱에서 바로 저장',
    pickedImage: '고른 사진',
    removeImage: '사진 빼기',
    imageHint: '사진은 통째로 분석해요. 보내기를 눌러 주세요.',
    /** 글을 쓰다가 사진을 골랐을 때 — 사진만 보내고 글은 입력창에 남는다 */
    imageFirstHint: '사진부터 보내요. 쓴 글은 남아 있어요.',
    placeholder: '문장을 붙여넣으세요',
    addImage: '사진 추가',
    /** 고른 사진을 읽지 못했을 때 (iCloud에서 받지 못함 등) */
    pickFailed: '사진을 불러오지 못했어요. 다시 시도해 주세요.',
    sendImage: '사진 보내기',
  },
};
