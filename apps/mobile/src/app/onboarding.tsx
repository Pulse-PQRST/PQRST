// F0 온보딩 — 가입하거나 로그인했는데 아직 온보딩을 마치지 않은 계정. 흐름과 화면은 OnboardingFlow
//   onboarded_at이 생기고 튜토리얼이 끝나면(lib/touring) 루트 Stack.Protected가 탭으로 바꾼다
import { useEffect } from 'react';

import { closeCurtain, openCurtain } from '@/components/Curtain';
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { applyOnboarding } from '@/lib/onboarding';
import { useProfile } from '@/lib/profile';
import { setTouring } from '@/lib/touring';

export default function Onboarding() {
  const { profile, refresh } = useProfile();
  // 도중에 로그아웃되는 등 화면이 사라지면 푼다
  useEffect(() => () => setTouring(false), []);
  return (
    <OnboardingFlow
      initialLangs={profile.target_lang ? [profile.target_lang] : []}
      onSave={async (r) => {
        setTouring(true); // 저장보다 먼저. 저장하는 사이 프로필을 새로 받아도 튜토리얼이 나오게
        const err = await applyOnboarding(profile.id, r);
        if (err) setTouring(false);
        return err;
      }}
      onFinish={async () => {
        // 새 프로필을 받아야 탭으로 바뀐다. 받는 동안은 버튼이 돌고, 받지 못하면 알려서 다시 누르게 한다
        const err = await refresh();
        if (err) return err;
        await closeCurtain();
        setTouring(false);
        openCurtain();
        return null;
      }}
    />
  );
}
