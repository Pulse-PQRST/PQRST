// 로그아웃 · 계정 삭제, 그리고 기기에 남은 이 계정의 것 치우기
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { saveDeckFailure } from './deck-notice';
import { clearNotifications } from './notifications';
import { LEGACY_KEY } from './prefs';
import { dropEvents, readEvents, writeToken } from './share-store';
import { supabase } from './supabase';

/**
 * 기기에 남은 계정의 것을 치운다. 로그아웃·계정 삭제·만료로 세션이 없어진 뒤 루트(_layout)가 부른다
 *   세션이 있는 동안 지우면 화면이 살아 있어 알림이나 공유 토큰이 다시 생길 수 있다
 *   level_notice(마지막으로 본 레벨 이벤트)는 둔다. 이벤트 번호는 모든 계정이 같이 써서 섞이지 않고, 지우면 옛 알림이 또 뜬다
 */
export async function forgetAccount(): Promise<void> {
  // 공유 확장이 전 계정으로 보내지 않게, 다음 계정에 옛 이벤트가 섞이지 않게
  writeToken(null);
  dropEvents(readEvents().length);
  await saveDeckFailure([]).catch(() => {});
  await AsyncStorage.removeItem(LEGACY_KEY).catch(() => {});
  if (Platform.OS !== 'web') await clearNotifications().catch(() => {});
}

/** 이 기기에서만 로그아웃한다. 세션을 기기에서 먼저 지우므로 인터넷이 없어도 된다 → 루트가 첫 화면으로 바꾼다 */
export async function logout(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) console.warn('logout', error.message);
}

/** 성공하면 로그아웃까지 끝나 첫 화면(온보딩)으로 돌아간다. 실패하면 false — 계정은 그대로라 다시 누를 수 있다 */
export async function deleteAccount(): Promise<boolean> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) {
    console.warn('delete account', error.message);
    return false;
  }
  // scope local — 서버 세션은 계정과 같이 지워졌다
  await logout();
  return true;
}
