// F0 온보딩 — 계정은 있는데 온보딩을 안 마친 경우 (개발용 고정 계정, 예전에 0-1에서 만든 익명 계정, 저장 실패 뒤)
//   흐름·화면은 OnboardingFlow 하나 (계정 없는 처음 실행은 OnboardingStart가 같은 흐름을 그림)
//   onboarded_at이 생기면 루트 Stack.Protected가 탭으로 바꾼다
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
        if (!err) await refresh();
        return err;
      }}
    />
  );
}
