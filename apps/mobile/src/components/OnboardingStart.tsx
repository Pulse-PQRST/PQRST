// 계정 없이 그리는 온보딩 (session.tsx status 'none')
//   12/17: 익명 계정은 온보딩을 다 마친 '시작하기'에서 만든다 (전엔 0-1 '다음'). 봇·중간에 나간 방문자는 계정이 안 생김
//   → 계정을 만들고(start) 그 자리에서 고른 값을 저장한 뒤 세션을 넘긴다 — 루트가 바로 탭으로
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { applyOnboarding } from '@/lib/onboarding';
import { useSessionState } from '@/lib/session';

export function OnboardingStart() {
  const { start } = useSessionState();
  return <OnboardingFlow allowRestore onFinish={(r) => start((userId) => applyOnboarding(userId, r))} />;
}
