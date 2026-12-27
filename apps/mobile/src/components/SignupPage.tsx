// 회원가입과 개인정보 동의를 한 화면에서 받는다 (components/StartFlow)
//   입력 칸과 동의를 모두 채워야 '동의하고 시작하기'가 켜진다. 계정이 생기면 동의한 시각을 바로 저장한다
//   오류는 버튼 위에 둔다. 동의 항목까지 내려온 상태에서는 입력 칸 옆의 오류가 보이지 않는다
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ConsentItems } from '@/components/ConsentItems';
import { useEmailPassword } from '@/components/EmailPasswordForm';
import { FirstTop, Heading } from '@/components/FirstScreen';
import { Button, ErrorText, Page, T } from '@/components/ui';
import { t } from '@/i18n';
import { type ConsentKey, CONSENTS } from '@/lib/consent';
import { ALLOW_GUEST } from '@/lib/guest';
import { logInstall } from '@/lib/install-log';
import { saveConsents } from '@/lib/onboarding';
import { useSessionState } from '@/lib/session';

export function SignupPage({
  email,
  onEmail,
  consents,
  onConsents,
  saving,
  onSaving,
  onReady,
  onLogin,
  onBack,
}: {
  email: string;
  onEmail: (email: string) => void;
  consents: ConsentKey[];
  onConsents: (consents: ConsentKey[]) => void;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onReady?: () => Promise<void>;
  onLogin: (email: string) => void;
  onBack: () => void;
}) {
  const { start } = useSessionState();
  const [guestError, setGuestError] = useState<string | null>(null);
  useEffect(() => {
    logInstall({ name: 'onboarding_view', step: 'account', index: 1 });
  }, []);

  const agreed = consents.length === CONSENTS.length;
  const save = async (userId: string) => {
    const err = await saveConsents(userId);
    if (!err) await onReady?.();
    return err;
  };
  const { fields, notice, submit, busy, valid } = useEmailPassword({
    mode: 'signup',
    ready: agreed,
    initialEmail: email,
    onEmail,
    onBusy: onSaving,
    afterCreate: save,
    onDone: () => {},
    onLogin,
  });
  const guest = async () => {
    onSaving(true);
    setGuestError(null);
    const err = await start(save);
    onSaving(false);
    if (err) setGuestError(t.onboarding.startFailed(err));
  };

  return (
    <Page
      top={<FirstTop />}
      contentStyle={{ gap: 32 }}
      footer={
        <>
          {notice}
          {guestError && <ErrorText>{guestError}</ErrorText>}
          <Button title={t.consent.agree} loading={busy} disabled={saving || !valid} onPress={submit} />
          {ALLOW_GUEST && <Button title={t.start.guest} kind="secondary" disabled={saving || !agreed} onPress={guest} />}
          <Button title={t.consent.back} kind="ghost" settle disabled={saving} onPress={onBack} />
        </>
      }
    >
      <Heading title={t.start.signup} />
      <View style={{ gap: 20 }}>{fields}</View>
      <View style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <T v="heading">{t.consent.title}</T>
          <T v="sub">{t.consent.sub}</T>
        </View>
        <ConsentItems items={CONSENTS} checked={consents} disabled={saving} onChange={onConsents} />
      </View>
    </Page>
  );
}
