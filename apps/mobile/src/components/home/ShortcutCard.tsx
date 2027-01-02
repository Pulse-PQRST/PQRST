// 홈의 단축어 연결 카드 (임시 웹앱, iPhone) — 아직 연결하지 않은 사람에게만. 연결하거나 닫으면 다시 나오지 않는다
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ShortcutSheet } from '@/components/settings/ShortcutSheet';
import { Icon, IconButton, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { useInbox } from '@/lib/inbox';
import { closeShortcutCard, SHORTCUT_ON, shortcutCardClosed, shortcutUsed } from '@/lib/shortcut';

export function ShortcutCard({ userId, lang }: { userId: string; lang: string | null }) {
  const c = useColors();
  const { refresh } = useInbox();
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState(false);
  const check = useCallback(() => {
    if (!SHORTCUT_ON) return;
    (async () => {
      if (await shortcutCardClosed(userId)) return setShow(false);
      const used = await shortcutUsed();
      if (used) closeShortcutCard(userId); // 다음부터는 서버에 묻지 않는다
      setShow(!used);
    })().catch(() => {}); // 모르면 그대로 둔다
  }, [userId]);
  useFocusEffect(check);
  const close = () => {
    setShow(false);
    closeShortcutCard(userId);
  };
  if (!show) return null;
  return (
    <>
      <View style={[styles.card, { backgroundColor: c.fill }]}>
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={styles.main}>
          <View style={{ flex: 1, gap: 4 }}>
            <T v="item">{t.home.shortcut.title}</T>
            <T v="sub">{t.home.shortcut.sub}</T>
          </View>
          <Icon name="forward" size={20} />
        </Pressable>
        <IconButton name="close" label={t.common.close} onPress={close} />
      </View>
      <ShortcutSheet
        visible={open}
        auto
        userId={userId}
        lang={lang}
        onClose={() => {
          setOpen(false);
          check();
          refresh(); // 저장해 본 문장이 검토할 표현에 바로 보이게
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 4 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14 },
});
