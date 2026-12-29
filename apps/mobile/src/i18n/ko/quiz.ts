// 퀴즈 (app/quiz.tsx · components/quiz/ — 문제 화면, 결과 화면)
export const quiz = {
  /** 상단 제목 */
  title: '오늘의 학습',
  extraTitle: '추가 학습',
  skip: '건너뛰기',
  finishing: '결과 분석 중…',

  /** 중간에 나갈 때 확인 — 편집 화면의 '나가기'(고친 내용을 버림)와 달리 푼 문제는 남아서 '중단'으로 씀 */
  leave: {
    title: '학습을 중단할까요?',
    message: '지금까지 푼 문제는 저장돼요.',
    confirm: '중단하기',
    cancel: '계속하기',
  },

  /** 풀 문제가 없을 때 */
  empty: {
    title: '오늘은 복습할 표현이 없어요',
    sub: '다른 앱에서 문장을 공유하면\u2028표현이 저장돼요.',
    extraTitle: '더 학습할 표현이 없어요',
    extraSub: '새로운 표현을 저장하는 건 어떠신가요?',
  },

  /** 플래시카드 자기 평가 — 문제 화면 버튼과 결과 화면 '내 선택'에 같이 씀
   *  오늘 다시: 이번 세트 맨 뒤에 다시 냄 · 어려움·쉬움: 다음 복습 날짜는 FSRS가 정함 */
  rating: {
    again: '오늘 다시',
    hard: '어려움',
    easy: '쉬움',
  },

  /** 채점 결과 */
  correct: '정답',
  wrong: '오답',
  feedback: '피드백',
  /** 작문에서는 아래에 [다시 보내기] */
  gradeFailed: '채점하지 못했어요. 다시 시도해 주세요.',
  /** 푸는 사이 다른 기기에서 지운 표현 */
  removed: '이미 지운 표현이에요. 다음 문제로 넘어가 주세요.',

  flashcard: {
    flip: '뜻 보기',
    /** 앞면 위 안내 — 3번째 학습 */
    round: (n: number) => `${n}번째 학습`,
  },

  /** 일본어 문장의 한자 읽기 켜고 끄기 — 빈칸 문장과 플래시카드 예문 */
  furigana: '요미가나',

  cloze: {
    instruction: '빈칸을 채워 보세요',
    meaning: (meaning: string) => `뜻: ${meaning}`,
    placeholder: '빈칸에 들어갈 표현',
    dontKnow: '모르겠어요',
    nextQuestion: '다음',
    /** 답을 보내다 끊긴 뒤 고쳐 냈는데 앞의 답이 이미 채점돼 있을 때. 입력칸도 앞의 답으로 바뀐다 */
    gradedFirst: '이미 답을 입력했어요. 첫 번째 답으로 채점됩니다.',
    correctAnswer: (answer: string) => `정답: ${answer}`,
    /** 철자가 조금 틀렸지만 정답으로 친 경우 */
    spelling: (note: string) => `올바른 표기: ${note}`,
  },

  compose: {
    /** 저장한 문장의 번역을 줄 때. 원문은 답이라 제출한 뒤에만 보인다 */
    instruction: '이 뜻이 되도록 문장을 써 보세요',
    /** 상황을 줄 때 */
    situation: '상황에 맞는 문장을 써 보세요',
    /** 번역도 상황도 없을 때 */
    free: '아래 뜻이 들어간 문장을 써 보세요',
    quote: (translation: string) => `“${translation}”`,
    meaning: (meaning: string) => `연습할 뜻: ${meaning}`,
    /** 누르면 써야 할 표현이 나온다 */
    hint: '힌트 보기',
    hideHint: '힌트 닫기',
    placeholder: '내 문장',
    submit: '제출',
    /** 작문 채점 결과가 오답일 때. 결과 화면에서도 '오답' 대신 쓴다 */
    notQuite: '아쉬워요',
    /** AI가 채점하지 못했을 때 (연결 문제 등). 이유는 서버가 보낸 글로 아래에 보인다. 결과 화면에서도 쓴다 */
    ungraded: '채점 못 함',
    grading: 'AI 채점 중…',
    canSkip: '기다리지 않고 다음으로 넘어가도 돼요.\n결과는 마지막에 보여 드립니다.',
    modelAnswer: '모범 답안',
    /** AI가 내 문장을 고친 것. 고칠 것이 있을 때만 */
    corrected: '고친 문장',
    /** 이 문제가 연습시키려는 표현 */
    target: (expression: string) => `연습할 표현: ${expression}`,
  },

  result: {
    title: '오늘 학습 끝!',
    /** 오늘 풀 문제가 남았을 때 (건너뛴 문제, 목표를 채운 뒤 남은 다른 언어 문제), 세션을 닫지 못해 목표를 채웠는지 모를 때 */
    setTitle: '이번 학습 끝!',
    extraTitle: '추가 학습 끝!',
    /** solved는 오늘 합계, written은 이번 세트. 쓴 문장이 없으면 뺀다. 세션을 닫지 못해 오늘 합계를 모르면(today: false) solved도 이번 세트 */
    /** stacked: 글씨가 커서 한 줄에 안 들어갈 때. 둘째 줄이 '·'로 시작하지 않게 줄을 나눈다 */
    stats: (solved: number, written: number, today: boolean, stacked = false) =>
      `${today ? '오늘' : '이번에'} 푼 문제 ${solved}개${written ? `${stacked ? '\n' : ' · '}${today ? '이번에 ' : ''}쓴 문장 ${written}개` : ''}`,
    /** 연속 일수 아래 요일. 일요일부터 */
    weekdays: ['일', '월', '화', '수', '목', '금', '토'],
    /** 넘어가는 숫자 — 화면 읽기 */
    streakRoll: (n: number) => `연속 ${n}일`,
    goalMet: (streak: number) => `오늘 목표 달성! 연속 ${streak}일째`,
    /** 목표는 채웠는데 다른 언어나 새로 저장한 표현의 문제가 남았을 때. '이어서 학습' 위에 '목표 달성'이라고 하지 않는다 */
    goalMetLeft: (left: number, streak: number) => `연속 ${streak}일째예요.\n오늘 ${left}문제 남았어요.`,
    /** streak: 지금 이어지고 있는 날 수. 0이면 이어질 것이 없어 '연속 1일째' */
    goalLeft: (left: number, streak: number) => `오늘 ${left}문제 남았어요.\n${streak ? '마저 풀어야 연속학습이 이어져요.' : '마저 풀면 연속 1일째예요.'}`,
    /** 오늘 풀 카드가 없는 날, 추가 학습에서 아직 끝낸 카드가 없을 때 */
    goalOneMore: (streak: number) => `한 문제만 끝내면 ${streak ? '연속학습이 이어져요' : '연속 1일째예요'}.`,
    /** 다음 세트 버튼 — 오늘 남은 문제가 있을 때 / 없을 때 */
    again: '이어서 학습',
    extra: '추가 학습하기',
    home: '홈으로',
    /** 답은 저장됐는데 세션을 닫지 못해 오늘 목표와 연속 학습이 반영되지 않았을 때 */
    unsaved: '오늘 학습을 마무리하지 못했어요.\n잠시 뒤 다시 저장해 주세요.',
    saveAgain: '다시 저장',
    /** 있는 것만 적는다. 작문은 맞아도 피드백이 있으면 나온다 */
    reviewSection: { wrong: '틀린 문제', compose: '작문 피드백', both: '틀린 문제 · 작문 피드백' },
    /** 이번 세트의 표현만. 오늘 앞서 푼 것은 없다 */
    seenSection: '이번에 본 표현',

    /** 틀린 문제 한 줄의 유형 태그 */
    types: {
      flashcard: '카드',
      compose: '작문',
      cloze: '빈칸',
    },
    /** 틀린 문제 한 줄의 '라벨 | 값' */
    myChoice: '내 선택',
    mySentence: '내 문장',
    /** 작문을 비우고 냈을 때 */
    blank: '(쓰지 않음)',
    /** 작문을 다시 보내도 안 돼 피드백이 없을 때 */
    noGrade: '채점 결과를 받지 못했어요.',
    myAnswer: '내 답',
    /** 빈칸에서 '모르겠어요'를 눌렀을 때 */
    unknown: '(모름)',
  },
};
