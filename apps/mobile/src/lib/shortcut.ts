// 임시 웹앱의 iOS 단축어 연결 — 웹앱은 공유 시트에 나오지 않아서 단축어가 /capture로 바로 보낸다 (docs/web-temp-plan.md 2)
//   연결 키는 capture token이다. 아는 사람은 이 계정에 글을 보낼 수 있다. 원문은 이 기기에만 두고, 서버에는 해시만 있다
import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from './supabase';

const KEY = 'shortcut.key';

/** 단축어를 받는 iCloud 주소. 아직 만들지 않았으면 null이고 받기 버튼이 나오지 않는다 */
export const SHORTCUT_URL = process.env.EXPO_PUBLIC_SHORTCUT_URL || null;

interface Stored {
  token: string;
  userId: string;
}

async function read(): Promise<Stored | null> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as Stored | null;
    return typeof v?.token === 'string' ? v : null;
  } catch {
    return null;
  }
}

/** 이 계정으로 이 기기에서 만든 연결 키 */
export async function shortcutKey(userId: string): Promise<string | null> {
  const stored = await read();
  return stored?.userId === userId ? stored.token : null;
}

export async function createShortcutKey(userId: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_capture_token', { p_label: 'ios-shortcut' });
  if (error) throw error;
  await AsyncStorage.setItem(KEY, JSON.stringify({ token: data, userId } satisfies Stored));
  return data as string;
}

/** 서버에서 못 쓰게 한 다음 기기에서 지운다. 실패하면 던지고 키는 그대로 남는다 */
export async function disconnectShortcut(): Promise<void> {
  const stored = await read();
  if (!stored) return;
  const { error } = await supabase.rpc('revoke_capture_token', { p_token: stored.token });
  if (error) throw error;
  await forgetShortcut();
}

export const forgetShortcut = () => AsyncStorage.removeItem(KEY).catch(() => {});
