// AI 전송 안내와 동의 — 온보딩을 마쳤지만 profiles.ai_consent_at이 없는 계정에 홈보다 먼저 보인다
//   온보딩 단계가 아니라 따로 둔다: 로그인으로 들어온 사람과 전부터 쓰던 사람도 봐야 한다
//   동의하면 루트 Stack.Protected가 탭으로 바꾼다. 저장·문제·채점이 모두 AI를 써서, 동의하지 않으면 계정 삭제만 할 수 있다
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';

import { FirstTop, Heading, TextLink } from '@/components/OnboardingFlow';
import { Button, ErrorText, Page, T } from '@/components/ui';
import { t } from '@/i18n';
import { deleteAccount } from '@/lib/account';
import { ask } from '@/lib/ask';
import { PRIVACY_URL } from '@/lib/legal';
import { useProfile } from '@/lib/profile';

export default function AiConsent() {
  const { update } = useProfile();
  const [busy, setBusy] = useState<'agree' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const agree = async () => {
    if (busy) return;
    setBusy('agree');
    setError(null);
    const err = await update({ ai_consent_at: new Date().toISOString() });
    // 성공하면 이 화면이 사라진다
    if (!err) return;
    console.warn('ai consent', err);
    setBusy(null);
    setError(t.consent.saveFailed);
  };

  const decline = async () => {
    if (busy) return;
    const a = t.settings.account;
    if (!(await ask(a.removeTitle, a.removeBody, t.common.delete, { destructive: true }))) return;
    setBusy('decline');
    setError(null);
    // 성공하면 세션이 사라져 루트가 첫 화면(온보딩)으로 바꾼다
    if (await deleteAccount()) return;
    setBusy(null);
    setError(a.removeFailed);
  };

  return (
    <Page
      top={<FirstTop />}
      contentStyle={{ gap: 24 }}
      footer={
        <>
          <Button title={t.consent.agree} loading={busy === 'agree'} disabled={busy === 'decline'} onPress={agree} />
          <Button title={t.consent.decline} kind="ghost" loading={busy === 'decline'} disabled={busy === 'agree'} onPress={decline} />
        </>
      }>
      <Heading title={t.consent.title} sub={t.consent.sub} />
      <Item title={t.consent.what} body={t.consent.whatBody} />
      <Item title={t.consent.who} body={t.consent.whoBody} />
      <T v="sub">{t.consent.warning}</T>
      {PRIVACY_URL && <TextLink label={t.consent.policyLink} onPress={() => WebBrowser.openBrowserAsync(PRIVACY_URL!)} />}
      {error && <ErrorText>{error}</ErrorText>}
    </Page>
  );
}

function Item({ title, body }: { title: string; body: string }) {
  return (
    <View style={{ gap: 4 }}>
      <T v="heading">{title}</T>
      <T v="text">{body}</T>
    </View>
  );
}
