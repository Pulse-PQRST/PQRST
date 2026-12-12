import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { ActivityIndicator, AppState, Button, StyleSheet, Text, useColorScheme, View } from 'react-native';

import { AppOpenedTracker } from '@/lib/app-opened';
import { InboxProvider } from '@/lib/inbox';
import { useNotificationSync } from '@/lib/notifications';
import { ProfileProvider, useProfileState } from '@/lib/profile';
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
    if (state.status === 'error') SplashScreen.hideAsync();
  }, [state.status]);

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorView message={state.message} onRetry={retry} />;

  return (
    <ProfileProvider userId={state.session.user.id}>
      <ShareBridge userId={state.session.user.id} />
      <AppStack />
    </ProfileProvider>
  );
}

// 온보딩(F0) 전에는 온보딩만, 끝나면 탭·퀴즈(F6)·검토 상세(F5)·표현 상세(F9)
function AppStack() {
  const { state, refresh } = useProfileState();

  useEffect(() => {
    if (state.status !== 'loading') SplashScreen.hideAsync();
  }, [state.status]);

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorView message={state.message} onRetry={refresh} />;

  const onboarded = !!state.profile.onboarded_at && !!state.profile.target_lang;
  return (
    <InboxProvider>
      {onboarded && <OnboardedEffects />}
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Protected guard={onboarded}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="quiz" options={{ presentation: 'fullScreenModal', headerShown: false }} />
          <Stack.Screen name="capture/[id]" options={{ title: '검토' }} />
          <Stack.Screen name="expression/[id]" options={{ title: '' }} />
        </Stack.Protected>
        <Stack.Protected guard={!onboarded}>
          <Stack.Screen name="onboarding" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </InboxProvider>
  );
}

/** 온보딩 뒤에만: 복습 알림 예약(F8), 앱 열림 이벤트(H1) */
function OnboardedEffects() {
  useNotificationSync();
  return <AppOpenedTracker />;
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

function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator />
    </View>
  );
}

function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>서버에 연결하지 못했어요</Text>
      <Text style={styles.sub}>{message}</Text>
      <Button title="다시 시도" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  title: { fontSize: 17, fontWeight: '600' },
  sub: { color: '#888', textAlign: 'center' },
});
