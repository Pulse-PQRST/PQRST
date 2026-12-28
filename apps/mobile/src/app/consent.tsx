// 개인정보와 AI 전송 동의 — 받지 못한 동의가 있는 계정에 온보딩과 홈보다 먼저 보인다
//   새로 가입하는 사람은 회원가입(SignupPage)에서 같이 하므로 보지 않는다. 로그인으로 들어온 사람과 전부터 쓰던 사람이 본다
//   빠진 필수 동의와, 아직 켜지 않은 선택 동의만 묻는다. 동의하면 루트 Stack.Protected가 온보딩이나 탭으로 바꾼다
//   저장·문제·채점이 모두 AI를 써서, 동의하지 않으면 로그아웃하거나 계정을 삭제할 수 있다
import { useState } from 'react';

import { ConsentItems } from '@/components/ConsentItems';
import { FirstTop, Heading, TextLink } from '@/components/FirstScreen';
import { Button, ErrorText, Page } from '@/components/ui';
import { t } from '@/i18n';
import { deleteAccount, logout } from '@/lib/account';
import { ask } from '@/lib/ask';
import { canStart, consentPatch, consentsToAsk, type ConsentKey } from '@/lib/consent';
import { useProfile } from '@/lib/profile';
import { useSession } from '@/lib/session';

export default function Consent() {
  const { profile, update } = useProfile();
  const anonymous = useSession().user.is_anonymous === true;
  // 저장하는 순간 목록이 비어 화면이 바뀌지 않게 처음 값을 쓴다
  const [items] = useState(() => consentsToAsk(profile));
  const [checked, setChecked] = useState<ConsentKey[]>([]);
  const [busy, setBusy] = useState<'agree' | 'leave' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const agree = async () => {
    if (busy) return;
    setBusy('agree');
    setError(null);
    const err = await update(consentPatch(items, checked, new Date().toISOString()));
    // 성공하면 이 화면이 사라진다
    if (!err) return;
    console.warn('consent', err);
    setBusy(null);
    setError(t.consent.saveFailed);
  };

  // 이메일이 있으면 로그아웃만 한다. 없으면 로그아웃한 뒤 다시 들어올 길이 없어 삭제라고 알리고 지운다
  const back = async () => {
    if (busy) return;
    if (anonymous) return remove();
    const a = t.settings.account;
    if (!(await ask(a.logoutTitle, a.logoutBody, a.logout))) return;
    setBusy('leave');
    await logout().finally(() => setBusy(null));
  };

  const remove = async () => {
    if (busy) return;
    const a = t.settings.account;
    if (!(await ask(a.removeTitle, a.removeBody, t.common.delete, { destructive: true }))) return;
    setBusy('leave');
    setError(null);
    // 성공하면 세션이 사라져 루트가 처음 화면으로 바꾼다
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
            disabled={busy === 'leave' || !canStart(items, checked)}
            onPress={agree}
          />
          <Button title={t.consent.back} kind="ghost" loading={busy === 'leave'} disabled={busy === 'agree'} onPress={back} />
        </>
      }
    >
      <Heading title={t.consent.title} sub={t.consent.sub} />
      <ConsentItems items={items} checked={checked} disabled={busy !== null} onChange={setChecked} />
      {!anonymous && <TextLink label={t.settings.account.remove} onPress={remove} />}
    </Page>
  );
}
