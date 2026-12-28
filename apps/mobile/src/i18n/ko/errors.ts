// 오류 문구 — 사용자에게 키·코드 이름은 보여주지 않는다
export const errors = {
  generic: '문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.',
  /** 연결이 끊겨 요청이 실패함 */
  network: '인터넷 연결을 확인하고 다시 시도해 주세요.',
  /** 연결이 끊긴 동안 화면 맨 위 띠 */
  offlineBand: '인터넷에 연결되지 않았어요. 연결되면 다시 불러올게요.',
  loadFailed: '불러오지 못했어요',
  retryFailed: '다시 분석하지 못했어요.\n잠시 뒤 다시 시도해 주세요.',
  /** 알림 창 제목 */
  saveFailed: '저장하지 못했어요',
  /** 버튼 위 오류 글 */
  saveFailedRetry: '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  deleteFailed: '삭제하지 못했어요',
  deleteFailedRetry: '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  notFound: '이미 지웠거나 찾을 수 없어요.',
  accountGone: '계정을 찾을 수 없어요. 다시 로그인해 주세요.',
  sessionFailed: '시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  serverUnreachable: '서버에 연결하지 못했어요',
  /** 토큰이 만료된 채 인터넷 없이 앱을 열었을 때 */
  offline: '인터넷 연결을 확인해 주세요.\n연결되면 바로 들어가요.',
  needOneLanguage: '1개 이상의 학습 언어를 설정해야 해요.',

  /** 보내기(capture) 실패 — capture-client.captureErrorMessage */
  capture: {
    network: '인터넷 연결을 확인하고 다시 보내 주세요.',
    setupRequired: '아직 공유할 수 없어요.\n앱을 열어 로그인과 초기 설정을 마쳐 주세요.',
    textTooLong: (max: number) => `${max}자 이하로 줄여 주세요.`,
    imageTooLarge: '사진이 너무 커요.',
    imageUnsupported: '이 사진은 보낼 수 없어요.',
    /** 하루에 보낼 수 있는 수(사진은 더 적다)를 넘었을 때 */
    dailyLimit: '오늘은 더 보낼 수 없어요.\n내일 다시 보내 주세요.',
    other: '보내지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  },

  /** 분석 실패 — review.errorText */
  analysis: {
    other: '분석하지 못했어요.',
    noExpressions: '저장할 표현을 찾지 못했어요.',
    unsupportedLanguage: '영어·스페인어·프랑스어·일본어·중국어\u2028문장만 분석할 수 있어요.',
    imageUnreadable: '이 사진은 읽을 수 없어요.',
    serverConfig: '서버 설정 문제로 분석하지 못했어요.',
    dailyLimit: '오늘 AI 사용량을 다 썼어요.\n내일 다시 쓸 수 있어요.',
    /** 한도를 넘은 날이 지났을 때 */
    limitReset: 'AI 사용량을 다 써서 분석하지 못했어요.\n이제 다시 쓸 수 있어요.',
    /** 앱을 열면 동의 화면이 먼저 나오므로, 이 문구를 볼 때는 이미 동의한 뒤다 */
    consentRequired: 'AI 분석에 동의하기 전에 보낸 글이에요.',
    /** 시간 초과·과부하처럼 다시 하면 될 수 있는 것. 옆에 '다시 시도'가 있어 무엇이 안 됐는지만 말한다 */
    tryLater: '지금은 분석하지 못했어요.',
  },
};
