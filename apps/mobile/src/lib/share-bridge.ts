// 앱이 열릴 때마다 공유 확장 준비 (F1)
//   1. capture token이 없거나 다른 사용자 것이면 새로 발급 → App Group에 저장 (확장이 /capture 호출에 씀)
//      개인정보와 AI 전송에 동의하기 전에는 발급하지 않고, 남아 있던 것도 지운다 → 확장이 보내지 못한다
//   2. 확장이 쌓아 둔 H1 이벤트(share_opened 등)를 events로 보냄
import { logEvents } from './events';
import { dropEvents, isAvailable, readEvents, readToken, writeToken } from './share-store';
import { supabase } from './supabase';

/** 이벤트를 보내는 중인지 */
let sending = false;

export async function syncShareBridge(userId: string, consented: boolean): Promise<void> {
  if (!isAvailable()) return;
  if (!consented) return writeToken(null);

  const stored = readToken();
  if (!stored || stored.userId !== userId) {
    // 새로 받지 못해도 전 계정의 토큰이 남지 않게 먼저 지운다 (남으면 공유한 글이 전 계정으로 간다)
    writeToken(null);
    const { data, error } = await supabase.rpc('create_capture_token', { p_label: 'ios-share' });
    // 받는 사이 로그아웃했으면 쓰지 않는다
    const now = (await supabase.auth.getSession()).data.session?.user.id;
    if (!error && typeof data === 'string') {
      if (now === userId) writeToken({ token: data, userId });
    } else console.warn('capture token', error?.message);
  }

  // 보내는 중에 앱이 또 앞으로 오면 같은 것을 두 번 보내고, 두 번 지워서 새로 쌓인 것까지 잃는다
  if (sending) return;
  sending = true;
  try {
    const events = readEvents();
    if (events.length && (await logEvents(events))) dropEvents(events.length);
  } finally {
    sending = false;
  }
}
