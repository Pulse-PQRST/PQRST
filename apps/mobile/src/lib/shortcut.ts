// 임시 웹앱의 iOS 단축어 연결 — 웹앱은 공유 시트에 나오지 않아서 단축어가 /capture로 바로 보낸다 (docs/web-temp-plan.md 2)
//   연결 키는 capture token이다. 아는 사람은 이 계정에 글을 보낼 수 있다. 원문은 이 기기에만 두고, 서버에는 해시만 있다
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { isIphone } from './iphone-web';
import { supabase } from './supabase';

const KEY = 'shortcut.key';

/** 단축어를 받는 iCloud 주소. 아직 만들지 않았으면 null이고 받기 버튼이 나오지 않는다 */
export const SHORTCUT_URL = process.env.EXPO_PUBLIC_SHORTCUT_URL || null;

/** 온보딩과 홈에서 연결을 권할지. 받을 단축어가 있고 iPhone일 때만 */
export const SHORTCUT_ON = Platform.OS === 'web' && !!SHORTCUT_URL && isIphone(navigator.userAgent);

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

let making: Promise<string> | null = null;
/** 겹쳐 불러도 키는 하나만 만든다 */
export function createShortcutKey(userId: string): Promise<string> {
  making ??= makeKey(userId).finally(() => (making = null));
  return making;
}

async function makeKey(userId: string): Promise<string> {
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

const hashOf = async (token: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))), (b) => b.toString(16).padStart(2, '0')).join('');

/** 단축어로 저장한 적이 있는지. token을 주면 그 키로, 없으면 이 계정의 아무 키로나 (다른 기기에서 연결했을 수 있다) */
export async function shortcutUsed(token?: string): Promise<boolean> {
  let query = supabase
    .from('capture_tokens')
    .select('id')
    .eq('label', 'ios-shortcut')
    .is('revoked_at', null)
    .not('last_used_at', 'is', null);
  if (token) query = query.eq('token_hash', await hashOf(token));
  const { data, error } = await query.limit(1);
  if (error) throw error;
  return data.length > 0;
}

const CARD_KEY = 'shortcut.card_closed';
/** 홈의 연결 카드를 닫은 계정 */
export const shortcutCardClosed = async (userId: string) => (await AsyncStorage.getItem(CARD_KEY)) === userId;
export const closeShortcutCard = (userId: string) => AsyncStorage.setItem(CARD_KEY, userId).catch(() => {});
