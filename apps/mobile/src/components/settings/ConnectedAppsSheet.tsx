// 설정 → 연결된 앱 — Claude에서 허용한 것과 연결 끊기
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorText, ListItem, Sheet, T } from '@/components/ui';
import { t } from '@/i18n';
import { ask } from '@/lib/ask';
import { type ConnectedApp, disconnectApp } from '@/lib/connected-apps';
import { isNetworkError } from '@/lib/connection';
import { shortDate } from '@/lib/dates';
import { LOCAL_APP } from '@/lib/oauth-hosts';

import { useOnOpen } from './use-on-open';

const s = t.settings.apps;

export function ConnectedAppsSheet({
  visible,
  onClose,
  apps,
  onDisconnected,
}: {
  visible: boolean;
  onClose: () => void;
  apps: ConnectedApp[];
  onDisconnected: (id: string) => void;
}) {
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useOnOpen(visible, () => setError(null));

  const disconnect = async (app: ConnectedApp) => {
    if (disconnecting || !(await ask(s.disconnectTitle(app.name), s.disconnectBody, s.disconnect, { destructive: true }))) return;
    setDisconnecting(app.id);
    setError(null);
    try {
      await disconnectApp(app.id);
      onDisconnected(app.id);
      if (apps.length === 1) onClose();
    } catch (e) {
      setError(isNetworkError(e) ? t.errors.network : s.disconnectFailed);
    } finally {
      setDisconnecting(null);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={s.title}>
      <T v="text">{s.info}</T>
      <View>
        {apps.map((a, i) => (
          <ListItem
            key={a.id}
            title={a.name}
            sub={[s.connectedAt(shortDate(a.connectedAt)), a.from && (a.from === LOCAL_APP ? s.local : s.unverified(a.from))].filter(Boolean).join('\n')}
            subLines={0} // 주소는 끝부분이 진짜 주인이라 자르지 않는다
            divider={i < apps.length - 1}
            right={<Button title={s.disconnect} label={s.disconnectLabel(a.name)} kind="ghost" loading={disconnecting === a.id} onPress={() => disconnect(a)} />}
          />
        ))}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
    </Sheet>
  );
}
