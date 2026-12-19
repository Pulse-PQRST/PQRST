// 퀴즈 (app/quiz.tsx · components/quiz/ — 문제 화면, 결과 화면)
export const quiz = {
  /** 상단 제목 */
  title: '오늘의 퀴즈',
  extraTitle: '추가 학습',
  skip: '건너뛰기',
  finishing: '결과를 모으고 있어요',

  /** 중간에 나갈 때 확인 */
  leave: {
    title: '그만할까요?',
    message: '푼 문제는 저장돼요.',
    confirm: '그만하기',
    cancel: '계속 풀기',
  },

  /** 풀 문제가 없을 때 */
  empty: {
    title: '오늘 복습할 표현이 없어요',
    sub: '다른 앱에서 문장을 공유해 표현을 저장해 보세요.',
    extraTitle: '더 학습할 표현이 없어요',
    extraSub: '표현을 더 저장하면 추가로 학습할 수 있어요.',
  },

  /** 플래시카드 자기 평가 — 문제 화면 버튼과 결과 화면 '내 선택'에 같이 씀 */
  rating: {
    again: '다시',
    hard: '어려움',
    easy: '쉬움',
  },

  /** 채점 결과 */
  correct: '정답',
  wrong: '오답',
  feedback: '피드백',
  gradeFailed: '채점하지 못했어요',

  flashcard: {
    flip: '뒤집기',
    /** 앞면 위 안내 — 외국어 → 한국어 · 3회째 학습 */
    direction: (n: number) => `외국어 → 한국어 · ${n}회째 학습`,
  },

  cloze: {
    instruction: '빈칸을 채워보세요',
    hint: (hint: string) => `힌트: ${hint}`,
    placeholder: '빈칸에 들어갈 말',
    dontKnow: '모르겠어요',
    nextQuestion: '다음 문제',
    correctAnswer: (answer: string) => `정답: ${answer}`,
    /** 철자가 조금 틀렸지만 정답으로 친 경우 */
    spelling: (note: string) => `올바른 표기: ${note}`,
  },

  compose: {
    instruction: '이 뜻이 되도록 써보세요',
    /** 참고할 문맥 — 따옴표 포함 */
    context: (ctx: string) => `참고: “${ctx}”`,
    placeholder: '문장을 써 주세요',
    submit: '제출',
    /** 작문 채점 결과가 오답일 때 */
    notQuite: '아쉬워요',
    gradeFailed: '채점하지 못했어요 · 모범 답안을 참고해 주세요',
    grading: 'AI 채점 중…',
    checking: '확인 중',
    canSkip: '기다리지 않고 다음 문제로 넘어갈 수 있어요. 결과는 결과 화면에 붙어요.',
    modelAnswer: '모범 답안',
    /** 이 문제가 연습시키려는 표현 */
    target: (expression: string) => `출제 의도: ${expression}`,
  },

  result: {
    title: '오늘 퀴즈 끝!',
    extraTitle: '추가 학습 끝!',
    stats: (solved: number, written: number) => `오늘 푼 문제 ${solved}개 · 만든 문장 ${written}개`,
    goalMet: (streak: number) => `오늘 목표 달성 · 연속 ${streak}일`,
    goalLeft: (goal: number, left: number) =>
      `오늘 목표(${goal}문제)까지 ${left}문제 남았어요 · 남은 복습이나 추가 학습으로 채우면 연속 학습이 이어져요`,
    /** 다음 세트 버튼 — 오늘 남은 문제가 있을 때 / 기한 전 카드만 있을 때 */
    again: '한 세트 더 풀기',
    extra: '추가 학습하기',
    home: '홈으로',
    reviewSection: '틀린 문제 · 작문 피드백',
    seenSection: '오늘 본 표현',

    /** 틀린 문제 한 줄의 유형 태그 */
    types: {
      flashcard: '플래시카드',
      compose: '작문',
      cloze: '빈칸',
    },
    /** 틀린 문제 한 줄의 '라벨 | 값' */
    myChoice: '내 선택',
    mySentence: '내 문장',
    /** 작문을 비우고 냈을 때 */
    blank: '(비움)',
    noGrade: '채점 결과를 받지 못했어요',
    myAnswer: '내 답',
    /** 빈칸에서 '모르겠어요'를 눌렀을 때 */
    unknown: '(모름)',
  },
};
