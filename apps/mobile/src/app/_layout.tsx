import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { ActivityIndicator, AppState, Button, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { SessionProvider, useSessionState } from '@/lib/session';
import { syncShareBridge } from '@/lib/share-bridge';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <SessionProvider>
        <Gate />
      </SessionProvider>
    </ThemeProvider>
  );
}

function Gate() {
  const { state, retry } = useSessionState();

  useEffect(() => {
    if (state.status !== 'loading') SplashScreen.hideAsync();
  }, [state.status]);

  if (state.status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (state.status === 'error') {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>서버에 연결하지 못했어요</Text>
        <Text style={styles.sub}>{state.message}</Text>
        <Button title="다시 시도" onPress={retry} />
      </View>
    );
  }

  // 하단 탭: 홈 · 검토(F5) · 저장 목록(F9) · 설정 — 퀴즈(F6)·온보딩(F0)은 탭 밖 화면으로 추가 예정
  return (
    <>
      <ShareBridge userId={state.session.user.id} />
      <NativeTabs>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Label>홈</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="house" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="review">
          <NativeTabs.Trigger.Label>검토</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="tray" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="library">
          <NativeTabs.Trigger.Label>저장 목록</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="books.vertical" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="settings">
          <NativeTabs.Trigger.Label>설정</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="gearshape" />
        </NativeTabs.Trigger>
      </NativeTabs>
    </>
  );
}

/** 앱이 열리거나 앞으로 올 때마다 공유 확장용 token·이벤트 동기화 (F1) */
function ShareBridge({ userId }: { userId: string }) {
  useEffect(() => {
    const run = () => syncShareBridge(userId).catch((e) => console.warn('share bridge', e));
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [userId]);
  return null;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  title: { fontSize: 17, fontWeight: '600' },
  sub: { color: '#888', textAlign: 'center' },
});
