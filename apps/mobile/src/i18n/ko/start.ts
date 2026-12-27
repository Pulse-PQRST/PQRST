// 계정이 없을 때의 처음 화면과 회원가입 (components/StartFlow, SignupPage). 동의 문구는 consent.ts
export const start = {
  signup: '회원가입',
  login: '로그인',
  loginBody: '이메일과 PW를 입력해 주세요.',
  email: '이메일 (ID)',
  emailExample: 'name@example.com',
  password: '비밀번호 (PW)',
  passwordRule: (min: number) => `${min}자 이상`,
  /** 가입 없이 시작하기를 켠 빌드에서만 보인다 (lib/guest.ts) */
  guest: '가입 없이 시작하기',
};
