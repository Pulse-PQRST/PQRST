import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { isOffline, setProbe, subscribeConnection, trackedFetch } from './connection';
import { timedFetch } from './server-clock';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  throw new Error(
    // i18n-ignore 개발자용
    'EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY가 없어요. apps/mobile/.env.example을 .env로 복사하세요.',
  );
}

// 연결이 끊겼는지 확인할 때 보내는 작은 요청 (connection.ts)
setProbe((signal) => fetch(`${url}/auth/v1/health`, { headers: { apikey: publishableKey }, signal }));

// 새 키(sb_publishable_…)만 쓴다. legacy anon 키 금지
export const supabase = createClient(url, publishableKey, {
  global: { fetch: timedFetch(trackedFetch) },
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/** 토큰 갱신이 실패하면 auth-js는 60초 동안 다시 해 보지 않고 같은 오류를 준다. '다시 시도'가 바로 되게 그 기록을 지운다 */
export function forgetRefreshFailure() {
  (supabase.auth as unknown as { lastRefreshFailure: unknown }).lastRefreshFailure = null;
}

// 다시 연결되면 화면들이 새로 불러오기 전에 지운다. 안 그러면 요청이 로그인 없이 나가 실패한다
subscribeConnection(() => {
  if (!isOffline()) forgetRefreshFailure();
});

// 앱이 앞에 있을 때만 토큰 자동 갱신 (Supabase RN 권장 패턴)
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
