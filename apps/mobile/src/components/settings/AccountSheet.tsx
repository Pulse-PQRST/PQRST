// 설정 → 계정 — 이메일 연결(익명 계정) 또는 로그아웃(이메일 계정), 맨 아래에 계정 삭제(확인 창 한 번)
import { useState } from 'react';

import { EmailPasswordForm } from '@/components/EmailPasswordForm';
import { Button, ErrorText, Sheet, T } from '@/components/ui';
import { t } from '@/i18n';
import { deleteAccount, logout } from '@/lib/account';
import { ask, tell } from '@/lib/ask';
import { logEvent } from '@/lib/events';
import { useSession } from '@/lib/session';

import { useOnOpen } from './use-on-open';

export function AccountSheet({ visible, onClose, title }: { visible: boolean; onClose: () => void; title: string }) {
  const { user } = useSession();
  const [linking, setLinking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [removeError, setRemoveError] = useState(false);
  useOnOpen(visible, () => setRemoveError(false));

  const signOut = async () => {
    if (!(await ask(t.settings.account.logoutTitle, t.settings.account.logoutBody, t.settings.account.logout))) return;
    // 연결이 느리면 몇 초 걸린다. 끝나면 루트가 첫 화면으로 바꾼다
    setLeaving(true);
    await logout().finally(() => setLeaving(false));
  };

  const removeAccount = async () => {
    if (removing) return;
    const ok = await ask(t.settings.account.removeTitle, t.settings.account.removeBody, t.common.delete, { destructive: true });
    if (!ok) return;
    setRemoving(true);
    setRemoveError(false);
    // 성공하면 세션이 사라져 루트가 처음 화면으로 바꾼다
    if (await deleteAccount()) return;
    setRemoving(false);
    setRemoveError(true);
  };

  return (
    // 연결하는 중에 닫으면 실패해도 알 수 없다
    <Sheet visible={visible} onClose={() => !linking && !removing && !leaving && onClose()} title={title}>
      {user.is_anonymous ? (
        <>
          <T v="text">{t.settings.account.anonymousInfo}</T>
          <EmailPasswordForm
            mode="link"
            onBusy={setLinking}
            onDone={(email) => {
              logEvent('setting_changed', { key: 'email_linked', from: null, to: 'linked' });
              onClose();
              tell(t.settings.account.linkedTitle, t.settings.account.linkedBody(email), t.common.confirm);
            }}
          />
        </>
      ) : (
        <>
          <T v="text">{t.settings.account.backedUp(user.email ?? '')}</T>
          <T v="caption">{t.settings.account.restoreHint}</T>
          <Button title={t.settings.account.logout} kind="secondary" loading={leaving} disabled={removing} onPress={signOut} />
          <Button title={t.common.close} kind="ghost" disabled={removing || leaving} onPress={onClose} />
        </>
      )}
      <T v="caption">{t.settings.account.userId(user.id.slice(0, 8))}</T>
      {removeError && <ErrorText>{t.settings.account.removeFailed}</ErrorText>}
      <Button title={t.settings.account.remove} kind="danger" loading={removing} disabled={linking || leaving} onPress={removeAccount} />
    </Sheet>
  );
}
