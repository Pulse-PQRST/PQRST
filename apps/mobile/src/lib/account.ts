// 계정 삭제 — 서버(/delete-account)가 계정과 기록을 모두 지우고, 기기에 남은 이 계정의 것도 치운다
import { Platform } from 'react-native';

import { clearNotifications } from './notifications';
import { dropEvents, readEvents, writeToken } from './share-store';
import { supabase } from './supabase';

/** 성공하면 로그아웃까지 끝나 첫 화면(온보딩)으로 돌아간다. 실패하면 false — 계정은 그대로라 다시 누를 수 있다 */
export async function deleteAccount(): Promise<boolean> {
  const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
  if (error) {
    console.warn('delete account', error.message);
    return false;
  }
  // 공유 확장이 지워진 계정으로 보내지 않게, 다음 계정에 옛 이벤트가 섞이지 않게
  writeToken(null);
  dropEvents(readEvents().length);
  // scope local — 서버 세션은 계정과 같이 지워졌다
  const out = await supabase.auth.signOut({ scope: 'local' });
  if (out.error) {
    console.warn('delete account sign out', out.error.message);
    return false;
  }
  // 로그아웃 뒤에 — 먼저 지우면 화면이 살아 있는 동안 다시 예약될 수 있다
  if (Platform.OS !== 'web') await clearNotifications().catch(() => {});
  return true;
}
