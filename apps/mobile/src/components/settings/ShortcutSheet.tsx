// 단축어 연결 시트 (임시 웹앱) — 설정과 홈의 연결 카드에서 연다
import { useState } from 'react';

import { ShortcutSteps, useShortcutConnect } from '@/components/ShortcutConnect';
import { Button, Sheet, T } from '@/components/ui';
import { t } from '@/i18n';
import { ask } from '@/lib/ask';
import { isNetworkError } from '@/lib/connection';
import { disconnectShortcut } from '@/lib/shortcut';

const s = t.settings.shortcut;

export function ShortcutSheet({
  visible,
  onClose,
  userId,
  lang,
  auto = false,
}: {
  visible: boolean;
  onClose: () => void;
  userId: string;
  lang: string | null;
  /** 열면 바로 키를 만들고, 연결 끊기는 숨긴다 (홈) */
  auto?: boolean;
}) {
  const state = useShortcutConnect({ userId, active: visible, auto });
  const [leaving, setLeaving] = useState(false);
  const disconnect = async () => {
    if (!(await ask(s.disconnectTitle, s.disconnectBody, s.disconnect, { destructive: true }))) return;
    setLeaving(true);
    state.setError(null);
    try {
      await disconnectShortcut();
      state.setKey(null);
    } catch (e) {
      state.setError(isNetworkError(e) ? t.errors.network : s.disconnectFailed);
    } finally {
      setLeaving(false);
    }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={s.title}>
      <T v="text">{s.info}</T>
      <ShortcutSteps state={state} sample={sampleOf(lang)} />
      {!auto && state.key && <Button title={s.disconnect} kind="danger" loading={leaving} onPress={disconnect} />}
    </Sheet>
  );
}

/** 저장해 볼 문장. 튜토리얼과 같은 것 */
export const sampleOf = (lang: string | null | undefined) => (t.tutorial.samples[lang ?? 'en'] ?? t.tutorial.samples.en).sentence;
