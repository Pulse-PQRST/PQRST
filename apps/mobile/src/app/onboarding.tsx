// F0 온보딩 — 가입하거나 로그인했는데 아직 온보딩을 마치지 않은 계정. 흐름과 화면은 OnboardingFlow
//   onboarded_at이 생기면 루트 Stack.Protected가 탭으로 바꾼다
import { closeCurtain, openCurtain } from '@/components/Curtain';
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { applyOnboarding } from '@/lib/onboarding';
import { useProfile } from '@/lib/profile';

export default function Onboarding() {
  const { profile, refresh } = useProfile();
  return (
    <OnboardingFlow
      initialLangs={profile.target_lang ? [profile.target_lang] : []}
      onFinish={async (r) => {
        const err = await applyOnboarding(profile.id, r);
        if (err) return err;
        await closeCurtain();
        // 새 프로필을 받아야 탭으로 바뀐다. 받지 못하면 알려서 다시 누르게 한다 (다시 저장해도 겹치지 않는다)
        return refresh().finally(openCurtain);
      }}
    />
  );
}
