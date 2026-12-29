// 온보딩 다시 보기 (개발용) — `npm run onboarding`으로 연다. 로그아웃하지 않아도 되고, 끝까지 눌러도 아무것도 저장하지 않는다
import { Redirect, router, useLocalSearchParams } from 'expo-router';

import { closeCurtain, openCurtain } from '@/components/Curtain';
import { OnboardingFlow } from '@/components/OnboardingFlow';

export default function OnboardingReplay() {
  // 보는 중에 명령을 다시 치면 처음부터
  const { run, from } = useLocalSearchParams<{ run?: string; from?: string }>();
  if (!__DEV__) return <Redirect href="/" />;
  return (
    <OnboardingFlow
      key={run}
      replay
      tutorialOnly={from === 'tutorial'}
      onSave={async () => null}
      onFinish={async () => {
        await closeCurtain();
        router.replace('/');
        openCurtain();
        return null;
      }}
    />
  );
}
