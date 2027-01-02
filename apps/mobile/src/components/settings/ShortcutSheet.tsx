// 설정 → 단축어 연결 (임시 웹앱) — 연결 키를 만들어 복사하고, 단축어를 받는다
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { Button, ErrorText, Sheet, T } from '@/components/ui';
import { t } from '@/i18n';
import { ask } from '@/lib/ask';
import { isNetworkError } from '@/lib/connection';
import { createShortcutKey, disconnectShortcut, SHORTCUT_URL, shortcutKey } from '@/lib/shortcut';

import { useOnOpen } from './use-on-open';

const s = t.settings.shortcut;

export function ShortcutSheet({ visible, onClose, userId }: { visible: boolean; onClose: () => void; userId: string }) {
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<'create' | 'disconnect' | null>(null);
  const [copied, setCopied] = useState(false);
  /** 복사할 수 없는 브라우저 → 키를 그대로 보여 주고 직접 복사하게 한다 */
  const [manual, setManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useOnOpen(visible, () => {
    setCopied(false);
    setManual(false);
    setError(null);
  });
  useEffect(() => {
    if (visible) shortcutKey(userId).then(setKey);
  }, [visible, userId]);

  const run = async (kind: 'create' | 'disconnect', job: () => Promise<string | null>) => {
    setBusy(kind);
    setError(null);
    try {
      setKey(await job());
      setCopied(false);
      setManual(false);
    } catch (e) {
      setError(isNetworkError(e) ? t.errors.network : kind === 'create' ? s.createFailed : s.disconnectFailed);
    } finally {
      setBusy(null);
    }
  };
  // iOS는 누른 그 자리에서만 복사를 허락한다. 키 만들기와 복사를 한 번에 하지 않는다
  const copy = () => {
    if (!key) return;
    const done = navigator.clipboard?.writeText(key);
    if (done) done.then(() => setCopied(true), () => setManual(true));
    else setManual(true);
  };
  const disconnect = async () => {
    if (!(await ask(s.disconnectTitle, s.disconnectBody, s.disconnect, { destructive: true }))) return;
    run('disconnect', () => disconnectShortcut().then(() => null));
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={s.title}>
      <T v="text">{s.info}</T>
      <View style={{ gap: 8 }}>
        {s.steps.map((step, i) => (
          <T key={step} v="text">
            {i + 1}. {step}
          </T>
        ))}
      </View>
      <T v="sub">{s.secret}</T>
      {manual && key && (
        <T v="text" selectable>
          {key}
        </T>
      )}
      {error && <ErrorText>{error}</ErrorText>}
      {key ? (
        <Button title={copied ? s.copied : s.copy} onPress={copy} />
      ) : (
        <Button title={s.create} loading={busy === 'create'} onPress={() => run('create', () => createShortcutKey(userId))} />
      )}
      {SHORTCUT_URL ? (
        <Button title={s.get} kind="secondary" disabled={!key} onPress={() => Linking.openURL(SHORTCUT_URL!)} />
      ) : (
        <T v="sub">{s.notReady}</T>
      )}
      {key && <Button title={s.disconnect} kind="danger" loading={busy === 'disconnect'} onPress={disconnect} />}
    </Sheet>
  );
}
