import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, StyleSheet, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AskHost } from '@/components/AskHost';
import { InstallGate } from '@/components/InstallGate';
import { Curtain } from '@/components/Curtain';
import { ReportTab } from '@/components/ReportTab';
import { StartFlow } from '@/components/StartFlow';
import { Button, Loading, T, ToastProvider, useColors } from '@/components/ui';
import { forgetAccount } from '@/lib/account';
import { useAndroidShare } from '@/lib/android-share';
import { AppOpenedTracker } from '@/lib/app-opened';
import { hasConsented } from '@/lib/consent';
import { InboxProvider } from '@/lib/inbox';
import { useLegacyPrefsUpload } from '@/lib/prefs';
import { useNotificationSync } from '@/lib/notifications';
import { ProfileProvider, useProfileState } from '@/lib/profile';
import { REPORT_ON } from '@/lib/report-context';
import { SessionProvider, useSessionState } from '@/lib/session';
import { syncShareBridge } from '@/lib/share-bridge';
import { useTouring } from '@/lib/touring';
import { t } from '@/i18n';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const scheme = useColorScheme();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={scheme === 'dark' ? DarkTheme : DefaultTheme}>
        {/* 토스트는 루트 하나, 화면 아래쪽. 네이티브 모달(퀴즈·편집) 위에는 안 보이므로 모달 안에서는 쓰지 않는다 */}
        <ToastProvider>
          <SessionProvider>
            <Gate />
          </SessionProvider>
        </ToastProvider>
        {/* 확인 창(lib/ask)도 루트 하나. 토스트와 달리 네이티브 모달 위에도 보인다 */}
        <AskHost />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function Gate() {
  const { state, retry } = useSessionState();

  useEffect(() => {
    if (state.status === 'none' || state.status === 'offline') SplashScreen.hideAsync();
  }, [state.status]);

  // 로그아웃·계정 삭제 뒤 (처음 켰을 때도 한 번. 그때는 지울 게 없다)
  useEffect(() => {
    if (state.status === 'none') forgetAccount();
  }, [state.status]);

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'offline') return <ErrorView message={t.errors.offline} onRetry={retry} />;
  // 아직 계정 없음 → 처음 화면. 동의하고 가입을 눌러야 계정을 만든다 (session.tsx)
  if (state.status === 'none') return <InstallGate><StartFlow /></InstallGate>;

  return (
    // key: 계정이 바뀌면 전 계정의 프로필·검토 목록을 비우고 처음부터 불러온다
    <ProfileProvider key={state.session.user.id} userId={state.session.user.id}>
      <ShareBridge userId={state.session.user.id} />
      <AppStack anonymous={state.session.user.is_anonymous === true} />
    </ProfileProvider>
  );
}

// 개인정보와 AI 전송 동의 → 온보딩(F0) → 탭 순서로 하나씩만 보인다. 탭(홈·저장 목록·설정) + 탭 밖 화면
//   검토 목록(F5 5-1)·표현 고르기(5-2)·퀴즈(F6)·표현 상세(9-3)·편집(9-4). 화면 위 막대는 각 화면의 TopBar
function AppStack({ anonymous }: { anonymous: boolean }) {
  const { state, refresh } = useProfileState();
  const touring = useTouring();

  useEffect(() => {
    if (state.status !== 'loading') SplashScreen.hideAsync();
  }, [state.status]);

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorView message={state.message} onRetry={refresh} />;

  const onboarded = !!state.profile.onboarded_at && !!state.profile.target_lang && !touring;
  const consented = hasConsented(state.profile);
  const ready = onboarded && consented;
  // 가입을 마치지 못한 익명 계정은 처음 화면부터
  const unfinished = !consented && !onboarded && anonymous;
  return (
    <InboxProvider>
      {ready && <OnboardedEffects />}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={ready}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="onboarding-replay" options={{ animation: 'none' }} />
          <Stack.Screen name="review" />
          <Stack.Screen name="capture/[id]" />
          <Stack.Screen name="decks" />
          <Stack.Screen name="quiz" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
          <Stack.Screen name="practice" options={{ presentation: 'fullScreenModal', gestureEnabled: false }} />
          <Stack.Screen name="expression/[id]/index" />
          <Stack.Screen name="expression/[id]/edit" options={{ presentation: 'modal' }} />
          <Stack.Screen name="expression/[id]/add-sense" options={{ presentation: 'modal' }} />
          {/* Android 공유 받기. iOS는 공유 확장(targets/share)이 따로 있다 */}
          <Stack.Screen name="share" options={{ presentation: 'modal', gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={unfinished}>
          <Stack.Screen name="start" />
        </Stack.Protected>
        <Stack.Protected guard={!consented && !unfinished}>
          <Stack.Screen name="consent" />
        </Stack.Protected>
        <Stack.Protected guard={consented && !onboarded}>
          <Stack.Screen name="onboarding" />
        </Stack.Protected>
      </Stack>
      <Curtain />
      {REPORT_ON && <ReportTab />}
    </InboxProvider>
  );
}

/** 온보딩과 동의 뒤에만: 복습 알림 예약(F8), 앱 열림 이벤트(H1), 옛 기기 설정 → DB 한 번, 기기 시간대 → profiles.timezone,
 *  Android 공유 받기 → /share */
function OnboardedEffects() {
  useNotificationSync();
  useAndroidShare();
  useLegacyPrefsUpload();
  useTimezoneSync();
  return <AppOpenedTracker />;
}

/** 서버용(나중의 원격 푸시·통계) 시간대 — 앱을 열거나 앞으로 올 때 기기 값으로 (켜 둔 채 여행). 로컬 알림은 기기 시계를 따라서 이 값이 필요 없음 */
function useTimezoneSync() {
  const { state, update } = useProfileState();
  const saved = state.status === 'ready' ? state.profile.timezone : null;
  useEffect(() => {
    const sync = () => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (saved && tz && tz !== saved) update({ timezone: tz }).catch(() => {});
    };
    sync();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => sub.remove();
  }, [saved, update]);
}

/** 앱이 열리거나 앞으로 올 때마다 공유 확장용 token·이벤트 동기화 (F1) */
function ShareBridge({ userId }: { userId: string }) {
  const { state } = useProfileState();
  const consented = state.status === 'ready' ? hasConsented(state.profile) : null;
  useEffect(() => {
    if (consented === null) return; // 아직 모름 (불러오는 중, 연결 안 됨)
    const run = () => syncShareBridge(userId, consented).catch((e) => console.warn('share bridge', e));
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [userId, consented]);
  return null;
}

// ProfileProvider 바깥이라 Page를 못 써서 바탕색을 직접 넣는다
function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  const c = useColors();
  return (
    <View style={[styles.center, { backgroundColor: c.bg }]}>
      <T v="item" style={{ textAlign: 'center' }}>
        {t.errors.serverUnreachable}
      </T>
      <T v="sub" style={{ textAlign: 'center' }}>
        {message}
      </T>
      <Button title={t.common.retry} kind="secondary" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
});
