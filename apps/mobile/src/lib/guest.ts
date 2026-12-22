// '가입 없이 시작하기'(익명 계정) — 기본은 꺼 둠. 테스트 배포에서는 모두 회원가입하고 시작한다 (12/22 결정)
//   켜려면 빌드 환경변수 EXPO_PUBLIC_ALLOW_GUEST=1 (.env 또는 eas.json의 env)
export const ALLOW_GUEST = process.env.EXPO_PUBLIC_ALLOW_GUEST === '1';
