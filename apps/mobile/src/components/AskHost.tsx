// 확인 창 (lib/ask.ts) — 루트에 하나. 제목 + 본문 + 취소·확인 버튼, 두 플랫폼 같은 모양
//   바깥을 눌러도 닫히지 않는다 (iOS 기본 확인 창과 같음). Android 뒤로 버튼은 취소
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Keyboard, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

import { t } from '@/i18n';
import { type AskRequest, currentAsk, subscribeAsk } from '@/lib/ask';

import { Button, Dialog, DialogBox, T, useColors } from './ui';

export function AskHost() {
  const req = useSyncExternalStore(subscribeAsk, currentAsk, currentAsk);
  const id = req?.id;
  useEffect(() => {
    if (id) Keyboard.dismiss(); // 키보드가 팝업을 가리지 않게
  }, [id]);
  // 닫을 때 한 프레임 늦게 뗀다. '이 창만 읽기'가 켜진 채로 떼면, 앱을 켜고 처음 여는 전체 화면(퀴즈)을 화면 읽기가 하나도 못 읽는다
  //   늘 띄워 두면 나중에 뜬 모달 아래에 깔리므로, 띄울 때마다 새로 올린다
  const [mounted, setMounted] = useState(false);
  const open = !!req;
  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(open));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // iOS의 Modal은 이미 떠 있는 모달(퀴즈·편집·시트) 위에 루트에서 띄울 수 없어서 창 맨 위에 직접 그린다
  if (Platform.OS === 'ios')
    return open || mounted ? (
      <FullWindowOverlay unstable_accessibilityContainerViewIsModal={open}>
        {req && (
          <DialogBox key={req.id}>
            <AskContent req={req} />
          </DialogBox>
        )}
      </FullWindowOverlay>
    ) : null;
  if (!req) return null;
  return (
    <Dialog key={req.id} visible onClose={() => req.answer(null)}>
      <AskContent req={req} />
    </Dialog>
  );
}

function AskContent({ req }: { req: AskRequest }) {
  const c = useColors();
  // 글자를 크게 쓰는 기기에서는 버튼 글자가 잘리지 않게 위아래로
  const stacked = useWindowDimensions().fontScale > 1.3;
  const button = stacked ? undefined : styles.half;
  return (
    <>
      <T v="heading">{req.title}</T>
      {req.message ? (
        <T v="text" style={{ color: c.sub }}>
          {req.message}
        </T>
      ) : null}
      <View style={stacked ? styles.column : styles.row}>
        {req.cancel !== null && (
          <Button title={req.cancel ?? t.common.cancel} kind="ghost" style={button} onPress={() => req.answer(false)} />
        )}
        <Button
          title={req.ok}
          kind={req.destructive ? 'danger' : 'primary'}
          style={{ ...button, ...(req.destructive && { borderWidth: 1, borderColor: c.error }) }}
          onPress={() => req.answer(true)}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  column: { flexDirection: 'column-reverse', gap: 8 },
  half: { flex: 1 },
});
