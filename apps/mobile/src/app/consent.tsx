// 개인정보와 AI 전송 동의 — 온보딩을 마쳤지만 받지 못한 동의가 있는 계정에 홈보다 먼저 보인다
//   새로 가입하는 사람은 온보딩의 동의 단계에서 먼저 하므로 보지 않는다. 로그인으로 들어온 사람과 전부터 쓰던 사람이 본다
//   빠진 것만 묻는다. 동의하면 루트 Stack.Protected가 탭으로 바꾼다
//   저장·문제·채점이 모두 AI를 써서, 동의하지 않으면 계정 삭제만 할 수 있다
import { useState } from 'react';

import { ConsentItems } from '@/components/ConsentItems';
import { FirstTop } from '@/components/FirstScreen';
import { Button, ErrorText, Page } from '@/components/ui';
import { t } from '@/i18n';
import { deleteAccount } from '@/lib/account';
import { ask } from '@/lib/ask';
import { consentPatch, type ConsentKey, missingConsents } from '@/lib/consent';
import { useProfile } from '@/lib/profile';

export default function Consent() {
  const { profile, update } = useProfile();
  // 저장하는 순간 목록이 비어 화면이 바뀌지 않게 처음 값을 쓴다
  const [items] = useState(() => missingConsents(profile));
  const [checked, setChecked] = useState<ConsentKey[]>([]);
  const [busy, setBusy] = useState<'agree' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const agree = async () => {
    if (busy) return;
    setBusy('agree');
    setError(null);
    const err = await update(consentPatch(items, new Date().toISOString()));
    // 성공하면 이 화면이 사라진다
    if (!err) return;
    console.warn('consent', err);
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
          {error && <ErrorText>{error}</ErrorText>}
          <Button
            title={t.consent.agree}
            loading={busy === 'agree'}
            disabled={busy === 'decline' || checked.length < items.length}
            onPress={agree}
          />
          <Button title={t.consent.decline} kind="ghost" loading={busy === 'decline'} disabled={busy === 'agree'} onPress={decline} />
        </>
      }
    >
      <ConsentItems items={items} checked={checked} disabled={busy !== null} onChange={setChecked} />
    </Page>
  );
}
