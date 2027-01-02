// 설정 탭 (app/(tabs)/settings.tsx) · 알림 설정 부품 (NotificationSheets) · 이메일 연동·불러오기 (EmailPasswordForm)
export const settings = {
  title: '설정',

  /** 묶음 제목 */
  groups: {
    account: '계정',
    learning: '학습',
    notifications: '알림',
    app: '앱',
  },

  /** 계정 — 이메일 연동 줄과 시트 */
  account: {
    emailLink: '이메일 연동',
    /** 이메일이 있는 계정이면 '이메일 연동' 대신 */
    profile: '프로필',
    /** 줄 아래 — 익명일 때 */
    notLinked: '이메일 연동 안 됨 · 연동하면 학습 기록이 백업돼요',
    /** 줄 아래 — 연동됐을 때 */
    backingUp: (email: string) => `${email} · 백업 중`,
    /** 시트 — 익명일 때 설명 */
    anonymousInfo:
      '지금은 앱을 지우면 기록이 사라져요.\n이메일과 PW를 정해 두면 앱을 지우거나\u2028기기를 바꿔도 다시 불러올 수 있어요.',
    linkedTitle: '이메일을 연동했어요',
    linkedBody: (email: string) => `${email}로\u2028학습 기록을 백업해요.`,
    /** 시트 — 연동됐을 때 */
    backedUp: (email: string) => `${email} 계정에\u2028학습 기록을 백업하고 있어요.`,
    restoreHint: '앱을 다시 깔거나 기기를 바꾸면\u2028처음 화면의 “로그인”으로 들어오세요.',
    /** 내부 계정 번호(user id) 앞 8자리 — 로그인 ID(이메일)와 헷갈리지 않게 'ID'라고 쓰지 않는다 */
    userId: (id: string) => `계정 번호 ${id}…`,
    /** 시트 — 로그아웃 (이메일이 있는 계정만) */
    logout: '로그아웃',
    logoutTitle: '로그아웃할까요?',
    logoutBody: '학습 기록은 계정에 남아 있어요.\n다시 쓰려면 ID와 PW로 로그인해 주세요.',
    /** 시트 맨 아래 — 계정 삭제 (빨간 글씨)와 확인 창 */
    remove: '계정 삭제',
    removeTitle: '계정을 삭제할까요?',
    removeBody: '저장한 표현과 학습 기록이 모두 지워지고,\u2028되돌릴 수 없어요.',
    removeFailed: '계정을 삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  },

  /** 학습 */
  learning: {
    autoSave: '자동 저장',
    autoSaveSub: '공유하면 추천 표현·뜻으로 바로 저장',
    reviewReminder: '학습 전 검토 안내',
    reviewReminderSub: '검토할 표현이 남아 있으면 학습 시작 전에 알려드려요',
    /** '하루 문제 개수' 아래 */
    quizSizeSub: '오늘 이만큼 풀면 연속학습이 이어져요',
    langs: '학습 언어',
    /** 학습 언어 빼기 확인. 언어 이름은 모두 '어'로 끝난다 */
    removeLangTitle: (label: string) => `${label}를 뺄까요?`,
    removeLangBody: '저장한 표현은 숨겨지고, 다시 추가하면 돌아와요.\n난이도 설정은 지워져요.',
    removeLang: '빼기',
    langsHint: '1개 이상 골라 주세요. ≡를 끌어 순서를 바꿀 수 있어요.',
    level: '난이도',
    /** '영어 중급' */
    langLevel: (name: string, level: string) => `${name} ${level}`,
    /** '영어 자동(입문)' */
    langLevelAuto: (name: string, level: string) => `${name} 자동(${level})`,
    levelAuto: '자동으로 맞춰가기',
    levelAutoSub: '학습 결과를 보고 한 단계씩 맞춰요',
    /** 자동일 때 지금 레벨 줄 — '인사와 짧은 자기소개를 할 수 있어요' 아래 줄에 '지금 (자동)' */
    levelCurrentAuto: (sub: string) => `${sub}\n지금 (자동)`,
    levelManualHint: '난이도를 직접 고르면 자동으로 맞춰가기 기능은 꺼져요',
  },

  /** 알림 — 설정 탭의 알림 묶음과 NotificationSheets(온보딩 알림 단계도 씀) */
  notifications: {
    review: '복습 알림',
    off: '꺼짐',
    /** '복습 알림' 아래 — 켜져 있을 때 */
    dailyMax: (n: number) => `하루 최대 ${n}번 · 평소 공부하는 시간에 맞춰 알려드려요`,
    /** 기기 알림이 꺼져 있을 때 — 플랫폼마다 설정 앱 이름 */
    osOffAndroid: '휴대폰 설정에서 알림이 꺼져 있어요',
    osOffIos: '아이폰 설정에서 알림이 꺼져 있어요',
    osOffWeb: '이 기기에서 알림을 허용하지 않았어요. 껐다 켜거나 아이폰 설정에서 허용해 주세요',
    /** 알림을 켜려는데 권한이 없을 때 (Alert) */
    permissionTitle: '알림이 꺼져 있어요',
    permissionBody: '설정 앱에서 알림을 허용해 주세요.',
    openSettings: '설정 열기',

    dailyCount: '하루 알림 횟수',
    dailyCountSub: '하루 최대 횟수예요. 학습한 날은 알림을 더 적게 보내요.',
    /** 슬라이더 값 — '하루 3번' */
    dailyCountValue: (n: number) => `하루 ${n}번`,
    /** 슬라이더 양 끝 */
    fewer: '적게',
    more: '많이',

    quiet: '방해 금지 시간',
    quietStart: '시작',
    quietEnd: '끝',
    quietHint: '이 시간에는 알림을 보내지 않아요.',

    streakNudge: '연속학습 지키기 알림',
    streakNudgeSub: '3일 이상 이어 온 날, 아직 학습 전이면 밤에 알려드려요',
  },

  /** 단축어 연결 — 임시 웹앱에서만 (ShortcutSheet) */
  shortcut: {
    title: '단축어 연결',
    sub: '다른 앱에서 글과 사진을 바로 저장해요',
    info: '아이폰 단축어를 추가하면 다른 앱의 공유 버튼으로 바로 저장할 수 있어요.',
    /** 1. 키 복사 */
    copyTitle: '연결 키를 복사해요',
    secret: '내 계정으로 저장하는 키예요. 다른 사람에게 알려 주지 마세요.',
    /** 2. 단축어 받기 */
    getTitle: '단축어를 추가해요',
    getHow: '추가할 때 물어보는 칸에 복사한 키를 붙여넣고 여기로 돌아와 주세요.',
    /** 3. 저장해 보기 */
    tryTitle: '한 번 저장해 봐요',
    tryHow: "아래 문장을 길게 눌러 선택하고, '공유'에서 'Pullin에 저장'을 골라요. 처음에 허용할지 물어보면 허용해 주세요.",
    waiting: '저장을 기다리고 있어요. 안 되면 1번부터 다시 해 주세요.',
    connected: '연결됐어요!',
    create: '연결 키 만들기',
    createFailed: '연결 키를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    copy: '연결 키 복사',
    copied: '복사했어요',
    get: '단축어 받기',
    notReady: '단축어는 준비 중이에요.',
    disconnect: '연결 끊기',
    disconnectTitle: '단축어 연결을 끊을까요?',
    disconnectBody: '지금 쓰는 단축어로는 더 저장할 수 없어요.\n다시 쓰려면 새 키를 넣어 주세요.',
    disconnectFailed: '연결을 끊지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  },

  /** 진동 — 이 기기에만 저장한다 */
  haptics: {
    title: '진동',
    sub: '문제를 풀거나 목표를 채우면 가볍게 울려요',
  },

  /** 앱 언어 */
  appLang: {
    title: '앱 언어 (Language)',
    /** 줄 아래 — 지금 앱 언어 */
    current: '한국어',
    /** 시트의 언어 항목 — 제목은 그 언어로, 아래는 영어로 */
    korean: '한국어',
    koreanSub: 'Korean',
    comingSoon: '다른 언어는 준비 중이에요',
  },

  /** 의견 보내기 — 맨 아래 줄과 시트 */
  feedback: {
    title: '의견 보내기',
    sub: '불편한 점이나 바라는 점을 알려 주세요',
    placeholder: '어떤 점이 불편했나요? 있었으면 하는 기능도 좋아요.',
    /** 아주 큰 글씨에서는 긴 안내 글이 잘린다 */
    placeholderShort: '어떤 점이 불편했나요?',
    send: '보내기',
    sent: '의견이 전송됐어요. 감사해요!',
    failed: '보내지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  },

  /** 신고 손잡이 (테스트용, ReportTab) */
  report: {
    title: '이 화면 신고',
    placeholder: '무엇이 이상했나요? 한 줄만 써도 돼요.',
    attached: (info: string) => `같이 보내는 정보: ${info}`,
  },

  /** 계정 → 연결된 앱 (Claude에서 허용한 것). 하나도 없으면 메뉴가 안 보인다 */
  apps: {
    title: '연결된 앱',
    info: '이 계정의 표현을 보고 저장할 수 있는 앱이에요.',
    connectedAt: (date: string) => `${date}에 연결`,
    /** 받는 곳이 Claude가 아닌 앱. 이름은 그 앱이 스스로 적은 것이라 믿을 수 없다 */
    unverified: (host: string) => `확인되지 않은 앱 · ${host}`,
    /** 컴퓨터에 설치된 앱 (Claude Code 등) */
    local: '컴퓨터에 설치된 앱',
    disconnect: '연결 끊기',
    /** 화면 읽기용. 앱마다 같은 버튼이 있다 */
    disconnectLabel: (name: string) => `${name} 연결 끊기`,
    disconnectTitle: (name: string) => `${name} 연결을 끊을까요?`,
    disconnectBody: '바로 쓸 수 없게 돼요.\n다시 쓰려면 그 앱에서 새로 연결해 주세요.',
    disconnectFailed: '연결을 끊지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  },
  /** ID(이메일)·PW 입력 (EmailPasswordForm) — 설정의 이메일 연동, 처음 화면의 회원가입·로그인 */
  email: {
    id: 'ID (이메일)',
    /** ID 칸 안의 예시 */
    idExample: 'name@example.com',
    password: 'PW',
    /** 새로 정하는 PW 칸 (연동·회원가입) */
    newPassword: (min: number) => `PW (${min}자 이상)`,
    link: '연동하기',
    login: '로그인',
    signUp: '가입하기',
    /** ID 칸을 벗어났을 때·제출할 때 — 입력 검사는 이메일 형식만 */
    invalidId: 'ID는 이메일 주소로 입력해 주세요.',
    /** 서버 오류 코드별 (link-email) */
    emailTaken: '이미 사용 중인 ID예요.\n기존 계정을 사용하려면 처음 화면에서 로그인해 주세요.',
    /** 회원가입에서 — 아래에 [로그인하기] */
    emailTakenLogin: '이미 가입한 ID예요. 로그인해 주세요.',
    goLogin: '로그인하기',
    alreadyLinked: '이미 가입된 계정이에요.\n가입된 ID/PW를 입력해 주세요.',
    invalidPassword: (min: number) => `PW는 ${min}자 이상으로 정해 주세요.`,
    linkFailed: '연동하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    signUpFailed: '가입하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    /** 연동·가입은 됐는데 다시 로그인이 안 됐을 때 */
    relogin: '연동은 됐지만 로그인에는 실패했어요.\nID와 PW로 다시 로그인해 주세요.',
    signUpRelogin: '가입은 됐지만 로그인에는 실패했어요.\n다시 로그인 화면에서 시도해 주세요.',
    /** 가입은 끝났는데 다른 ID나 PW로 다시 눌렀을 때 — 아래에 [로그인하기] */
    signUpAlready: '이미 가입된 계정이 있습니다.',
    loginFailed: 'ID 또는 PW가 맞지 않아요.',
    /** ID·PW와 상관없는 서버 문제 */
    loginUnavailable: '지금은 로그인하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  },
};
