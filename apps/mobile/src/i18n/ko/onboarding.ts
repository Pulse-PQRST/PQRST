// 첫 실행 온보딩 (components/OnboardingFlow.tsx) — 학습 언어 · 레벨 · 저장하는 법 · 자동 저장 · 알림 · 회원가입
export const onboarding = {
  startFailed: (err: string) => `시작하지 못했어요. 잠시 뒤 다시 눌러 주세요. (${err})`,

  /** 1. 학습 언어 */
  lang: {
    title: '어떤 언어를 공부하나요?',
    sub: '1개 이상 골라주세요',
  },

  /** 첫 화면 아래 로그인 · 6. 회원가입. skip은 가입 없이 시작하기를 켠 빌드에서만 보인다 (lib/guest.ts) */
  account: {
    loginLink: '이미 가입했나요? 로그인',
    title: '계정 만들기',
    sub: '앱을 다시 깔거나 기기를 바꿔도 학습 기록이 남아요',
    skip: '가입 없이 시작하기',
    loginTitle: '로그인',
    loginBody: '회원가입하거나 이메일을 연결할 때 정한 ID와 PW로 들어와요.',
  },

  /** 2. 언어별 레벨 */
  level: {
    title: (lang: string) => `${lang} 수준은 어느 정도인가요?`,
    sub: '앞으로의 학습에 적용돼요. 설정에서 바꿀 수 있어요.',
    /** 기본 덱 체크박스 (기본 선택) */
    deck: '기본 덱 추가하기',
    deckSub: '고른 수준의 단어와 숙어 30개. 하루 10개씩 나와요',
  },

  /** 4. 자동 저장 */
  autosave: {
    title: '공유한 표현,\n어떻게 저장할까요?',
    autoTitle: '자동 저장',
    autoSub: '추천 표현·뜻으로 바로 저장. 공유만 하면 끝',
    manualTitle: '직접 고르기',
    manualSub: "홈 '검토할 표현'에 모아두고 직접 골라요",
    changeLater: '설정에서 언제든 바꿀 수 있어요',
  },

  /** 5. 알림 */
  notify: {
    webTitle: '복습 알림은\n앱에서만 돼요',
    webSub: '웹에서는 홈의 오늘의 퀴즈로 복습해요',
    title: '복습할 때가 되면\n알려드려요',
    sub: '평소 공부하는 시간에 맞춰 보내고, 학습한 날은 보내지 않아요',
    dailyCount: '하루 알림 횟수',
    quietHours: '23:00~08:00에는 보내지 않아요. 설정에서 바꿀 수 있어요',
    start: '시작하기',
    /** 알림 단계 버튼. 누르면 OS 권한 창이 뜬다 */
    allow: '알림 받기',
    skip: '알림 안 받기',
  },

  /** 알림 예시 (F8 8-1 모양) — 제목·본문은 실제 알림 문구(notify.expressionTitle·expressionBody)를 쓴다 */
  preview: {
    time: '지금',
    caption: '알림 예시',
  },
};
