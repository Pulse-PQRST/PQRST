// F0 온보딩 — 계정은 있는데 온보딩을 안 마친 경우 (스크립트로 만든 테스트 계정, 예전에 0-1에서 만든 익명 계정, 저장 실패 뒤)
//   흐름·화면은 OnboardingFlow 하나 (계정 없는 처음 실행도 같은 흐름, OnboardingStart)
//   익명 계정(가입이 중간에 실패한 뒤 앱을 다시 연 경우 등)이면 처음 실행처럼 로그인·회원가입 단계를 보인다
//   onboarded_at이 생기면 루트 Stack.Protected가 탭으로 바꾼다
import { OnboardingFlow } from '@/components/OnboardingFlow';
import { applyOnboarding } from '@/lib/onboarding';
import { useProfile } from '@/lib/profile';
import { useSessionState } from '@/lib/session';

export default function Onboarding() {
  const { profile, refresh } = useProfile();
  const { state } = useSessionState();
  return (
    <OnboardingFlow
      newAccount={state.status === 'ready' && state.session.user.is_anonymous === true}
      onSignedUp={refresh}
      initialLangs={profile.target_lang ? [profile.target_lang] : []}
      onFinish={async (r) => {
        const err = await applyOnboarding(profile.id, r);
        if (!err) await refresh();
        return err;
      }}
    />
  );
}
