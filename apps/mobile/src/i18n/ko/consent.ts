// 개인정보 동의 (components/ConsentItems.tsx) — 온보딩의 동의 단계와 app/consent.tsx · 개인정보처리방침 링크(설정에서도 씀)
//   모으는 정보와 보관 기간은 개인정보처리방침(apps/oauth-consent/public/privacy.html)과 같아야 한다
export const consent = {
  title: '시작하기 전에\n동의가 필요해요',
  sub: '앱을 쓰는 데 모두 필요한 항목이에요.\n동의하지 않으면 앱을 쓸 수 없어요.',
  all: '모두 동의하기',
  required: (label: string) => `${label} (필수)`,
  items: {
    age: { title: '만 14세 이상이에요', details: [] as [string, string][] },
    privacy: {
      title: '개인정보 수집·이용에 동의해요',
      details: [
        [
          '모으는 것',
          '이메일, 비밀번호, 저장한 글과 사진과 가져온 앱 이름, 표현, 퀴즈 답과 학습 기록, 학습 언어·난이도·관심사·알림 설정, 시간대, 앱 사용 기록, 기기 종류, 보낸 의견',
        ],
        ['쓰는 곳', '로그인, 표현 찾기, 복습 문제와 일정 만들기, 알림, 오류 확인과 서비스 개선'],
        ['보관 기간', '계정을 삭제할 때까지'],
      ] as [string, string][],
    },
    ai: {
      title: '외부 AI로 보내는 데 동의해요',
      details: [
        ['보내는 것', '공유하거나 입력한 글과 사진, 저장한 표현, 퀴즈 답, 학습 언어와 난이도'],
        ['받는 곳', 'Anthropic(미국)의 Claude'],
        ['쓰는 곳', '표현 찾기, 문제 만들기, 채점'],
        ['보관 기간', '받은 날부터 최대 30일. 정책 위반 확인이나 법에 따라 더 길 수 있어요'],
      ] as [string, string][],
    },
  },
  warning: '비밀번호나 주민등록번호가 담긴 글과 사진은 보내지 마세요.',
  policy: '개인정보처리방침',
  policyLink: '개인정보처리방침 보기',
  /** 온보딩의 동의 단계 */
  next: '동의하고 계속하기',
  /** 이미 계정이 있는 사람 (app/consent.tsx) */
  agree: '동의하고 시작하기',
  decline: '동의하지 않고 계정 삭제',
  saveFailed: '저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
};
