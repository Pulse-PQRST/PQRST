// 단축어 연결 (임시 웹앱) — 키 복사 → 단축어 받기 → 한 번 저장해 보기
//   온보딩 끝(OnboardingFlow), 홈의 연결 카드(home/ShortcutCard), 설정(settings/ShortcutSheet)이 같이 쓴다
//   저장이 들어왔는지 서버에서 확인한다. 키를 잘못 붙여넣은 사람도 여기서 안다
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, StyleSheet, View } from 'react-native';

import { Pop } from '@/components/Pop';
import { Button, Card, ErrorText, Icon, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { isNetworkError } from '@/lib/connection';
import { createShortcutKey, SHORTCUT_URL, shortcutKey, shortcutUsed } from '@/lib/shortcut';

const s = t.settings.shortcut;
const CHECK_MS = 3000;

/** auto: 키가 없으면 바로 만든다. 설정에서는 끊자마자 새 키가 생기지 않게 버튼을 눌러 만든다 */
export function useShortcutConnect({ userId, active, auto }: { userId: string; active: boolean; auto: boolean }) {
  const [key, setKey] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 저장이 들어온 키 */
  const [usedKey, setUsedKey] = useState<string | null>(null);
  const connected = !!key && usedKey === key;

  const create = async () => {
    setMaking(true);
    setError(null);
    try {
      setKey(await createShortcutKey(userId));
    } catch (e) {
      setError(isNetworkError(e) ? t.errors.network : s.createFailed);
    } finally {
      setMaking(false);
    }
  };

  useEffect(() => {
    if (!active) return;
    let gone = false;
    (async () => {
      const made = (await shortcutKey(userId)) ?? (auto ? await createShortcutKey(userId) : null);
      if (!gone) setKey(made);
    })().catch((e) => !gone && setError(isNetworkError(e) ? t.errors.network : s.createFailed));
    return () => {
      gone = true;
    };
  }, [active, auto, userId]);

  useEffect(() => {
    if (!active || !key || connected) return;
    let gone = false;
    const check = () =>
      shortcutUsed(key)
        .then((used) => used && !gone && setUsedKey(key))
        .catch(() => {}); // 다음에 다시 본다
    check();
    const timer = setInterval(check, CHECK_MS);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && check()); // 단축어 앱에서 돌아왔을 때
    return () => {
      gone = true;
      clearInterval(timer);
      sub.remove();
    };
  }, [active, key, connected]);

  return { key, setKey, create, making, error, setError, connected };
}

/** sample: 저장해 볼 문장 */
export function ShortcutSteps({ state, sample }: { state: ReturnType<typeof useShortcutConnect>; sample: string }) {
  const c = useColors();
  const { key, create, making, error, connected } = state;
  const [copied, setCopied] = useState<string | null>(null);
  /** 복사할 수 없는 브라우저 → 키를 그대로 보여 주고 직접 복사하게 한다 */
  const [manual, setManual] = useState(false);
  // iOS는 누른 그 자리에서만 복사를 허락한다. 키 만들기와 복사를 한 번에 하지 않는다
  const copy = () => {
    if (!key) return;
    const done = navigator.clipboard?.writeText(key);
    if (done) done.then(() => setCopied(key), () => setManual(true));
    else setManual(true);
  };
  return (
    <View style={{ gap: 12 }}>
      <Step n={1} title={s.copyTitle}>
        <T v="sub">{s.secret}</T>
        {manual && key && (
          <T v="text" selectable>
            {key}
          </T>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        {key ? (
          <Button title={copied === key ? s.copied : s.copy} kind={copied === key ? 'secondary' : 'primary'} onPress={copy} />
        ) : (
          <Button title={s.create} loading={making} onPress={create} />
        )}
      </Step>
      <Step n={2} title={s.getTitle}>
        <T v="sub">{s.getHow}</T>
        {SHORTCUT_URL ? (
          <Button title={s.get} kind="secondary" disabled={!key} onPress={() => Linking.openURL(SHORTCUT_URL!)} />
        ) : (
          <T v="sub">{s.notReady}</T>
        )}
      </Step>
      <Step n={3} title={s.tryTitle}>
        <T v="sub">{s.tryHow}</T>
        <View style={[styles.sample, { backgroundColor: c.fill }]}>
          <T v="text" selectable>
            {sample}
          </T>
        </View>
        {/* 화면 읽기가 연결된 것을 바로 읽게 */}
        <View accessibilityLiveRegion="polite" style={styles.status}>
          {connected ? (
            <>
              <Pop>
                <Icon name="check" size={20} />
              </Pop>
              <T v="item">{s.connected}</T>
            </>
          ) : (
            key && (
              <>
                <ActivityIndicator size="small" color={c.sub} />
                <T v="sub" style={{ flex: 1 }}>
                  {s.waiting}
                </T>
              </>
            )
          )}
        </View>
      </Step>
    </View>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <Card style={{ gap: 12 }}>
      <T v="item">
        {n}. {title}
      </T>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  sample: { borderRadius: 12, padding: 12 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
