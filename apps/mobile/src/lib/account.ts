// 로그아웃 · 계정 삭제, 그리고 기기에 남은 이 계정의 것 치우기
import AsyncStorage from '@react-native-async-storage/async-storage';

import { clearImages } from './android-share';
import { saveDeckFailure } from './deck-notice';
import { forgetLevelNotice } from './level-notice';
import { clearNotifications, forgetDevice } from './notifications';
import { clearPhotoCache } from './photo-cache';
import { forgetKnown } from './practice-cards';
import { LEGACY_KEY } from './prefs';
import { dropEvents, readEvents, readToken, writeToken } from './share-store';
import { disconnectShortcut, forgetShortcut } from './shortcut';
import { supabase } from './supabase';

/**
 * 기기에 남은 계정의 것을 치운다. 로그아웃·계정 삭제·만료로 세션이 없어진 뒤 루트(_layout)가 부른다
 *   세션이 있는 동안 지우면 화면이 살아 있어 알림이나 공유 토큰이 다시 생길 수 있다
 */
export async function forgetAccount(): Promise<void> {
  // 공유 확장이 전 계정으로 보내지 않게, 다음 계정에 옛 이벤트가 섞이지 않게
  writeToken(null);
  dropEvents(readEvents().length);
  await forgetShortcut();
  clearImages();
  await clearPhotoCache();
  await saveDeckFailure([]).catch(() => {});
  await forgetLevelNotice().catch(() => {});
  await forgetKnown().catch(() => {});
  await AsyncStorage.removeItem(LEGACY_KEY).catch(() => {});
  await clearNotifications().catch(() => {});
}

const REVOKE_WAIT_MS = 3000;

/** 공유 토큰을 서버에서도 못 쓰게 한다. 로그인이 있어야 되므로 로그아웃 전에. 인터넷이 없으면 기기에서만 지운다 */
async function revokeShareToken(): Promise<void> {
  // 임시 웹앱의 단축어 키도. 둘이 같이 있는 기기는 없다
  await Promise.race([disconnectShortcut().catch((e) => console.warn('shortcut key', String(e))), new Promise((r) => setTimeout(r, REVOKE_WAIT_MS))]);
  const stored = readToken();
  if (!stored) return;
  const revoke = supabase.rpc('revoke_capture_token', { p_token: stored.token }).then(({ error }) => {
    if (error) console.warn('revoke capture token', error.message);
  });
  await Promise.race([revoke, new Promise((r) => setTimeout(r, REVOKE_WAIT_MS))]);
  writeToken(null);
}

/** 이 기기에서만 로그아웃한다. 세션을 기기에서 먼저 지우므로 인터넷이 없어도 된다 → 루트가 첫 화면으로 바꾼다 */
export async function logout(): Promise<void> {
  await Promise.all([
    revokeShareToken(),
    Promise.race([forgetDevice().catch((e) => console.warn('push device', String(e))), new Promise((r) => setTimeout(r, REVOKE_WAIT_MS))]),
  ]);
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) console.warn('logout', error.message);
}

/** 성공하면 로그아웃까지 끝나 처음 화면으로 돌아간다. 실패하면 false — 계정은 그대로라 다시 누를 수 있다 */
export async function deleteAccount(): Promise<boolean> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) {
    console.warn('delete account', error.message);
    return false;
  }
  // scope local — 서버 세션과 공유 토큰은 계정과 같이 지워졌다
  writeToken(null);
  await logout();
  return true;
}
