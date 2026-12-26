// 앱이 열릴 때마다 공유 확장 준비 (F1)
//   1. capture token이 없거나 다른 사용자 것이면 새로 발급 → App Group에 저장 (확장이 /capture 호출에 씀)
//      AI 전송에 동의하기 전에는 발급하지 않고, 남아 있던 것도 지운다 → 확장이 보내지 못한다
//   2. 확장이 쌓아 둔 H1 이벤트(share_opened 등)를 events로 보냄
import { logEvents } from './events';
import { dropEvents, isAvailable, readEvents, readToken, writeToken } from './share-store';
import { supabase } from './supabase';

export async function syncShareBridge(userId: string, consented: boolean): Promise<void> {
  if (!isAvailable()) return;
  if (!consented) return writeToken(null);

  const stored = readToken();
  if (!stored || stored.userId !== userId) {
    const { data, error } = await supabase.rpc('create_capture_token', { p_label: 'ios-share' });
    if (!error && typeof data === 'string') writeToken({ token: data, userId });
    else console.warn('capture token', error?.message);
  }

  const events = readEvents();
  if (events.length && (await logEvents(events))) dropEvents(events.length);
}
