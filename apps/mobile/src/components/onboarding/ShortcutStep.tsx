// 온보딩 끝의 단축어 연결 (임시 웹앱, iPhone에서만). 건너뛰면 홈의 카드와 설정에서 다시 할 수 있다
import type { ReactNode } from 'react';

import { Heading } from '@/components/FirstScreen';
import { sampleOf } from '@/components/settings/ShortcutSheet';
import { ShortcutSteps, useShortcutConnect } from '@/components/ShortcutConnect';
import { Button, Page, TopBar } from '@/components/ui';
import { t } from '@/i18n';
import { useProfile } from '@/lib/profile';

export function ShortcutStep({
  lang,
  onBack,
  onNext,
  saving,
  error,
}: {
  lang: string | undefined;
  onBack: () => void;
  onNext: () => void;
  saving: boolean;
  error: ReactNode;
}) {
  const { profile } = useProfile();
  const state = useShortcutConnect({ userId: profile.id, active: true, auto: true });
  return (
    <Page
      key="shortcut"
      top={<TopBar onBack={onBack} />}
      contentStyle={{ gap: 24 }}
      footer={
        <>
          {error}
          <Button
            title={state.connected ? t.common.next : t.onboarding.shortcut.later}
            kind={state.connected ? 'primary' : 'ghost'}
            loading={saving}
            onPress={onNext}
          />
        </>
      }
    >
      <Heading title={t.onboarding.shortcut.title} sub={t.onboarding.shortcut.sub} />
      <ShortcutSteps state={state} sample={sampleOf(lang)} />
    </Page>
  );
}
