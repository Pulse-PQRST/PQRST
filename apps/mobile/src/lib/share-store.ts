// 앱 ↔ 공유 확장이 같이 보는 저장소 (App Group, expo-targets AppGroupStorage)
//   captureToken   앱이 만든 capture token 원문 + 주인 user id (DB엔 해시만, schema.md capture_tokens)
//   pendingEvents  확장이 쌓은 H1 이벤트 — events.user_id가 필수라 확장은 직접 못 쓰고 앱이 열릴 때 보낸다
// App Group이 없는 환경(웹, Expo Go, 테스트)에선 아무것도 하지 않는다.
import { AppGroupStorage } from 'expo-targets';
import { Platform } from 'react-native';

export interface StoredToken {
  token: string;
  userId: string;
}

export interface PendingEvent {
  name: 'share_opened' | 'share_over_limit' | 'share_cancelled' | 'share_failed' | 'share_selection';
  props: Record<string, unknown>;
  client_ts: string;
}

const MAX_EVENTS = 200;
let storage: AppGroupStorage | null | undefined;

function store(): AppGroupStorage | null {
  if (storage !== undefined) return storage;
  // 공유 확장은 iOS만 (plan.md §11). 웹·Android에서 AppGroupStorage가 던지지 않아 token을 만들던 것을 막음
  if (Platform.OS !== 'ios') return (storage = null);
  try {
    const s = new AppGroupStorage();
    s.getKeys(); // App Group이 없으면 여기서 던진다
    storage = s;
  } catch {
    storage = null;
  }
  return storage;
}

export function readToken(): StoredToken | null {
  try {
    const v = store()?.get<StoredToken>('captureToken');
    return v && typeof v.token === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function writeToken(t: StoredToken | null): void {
  try {
    if (t) store()?.set('captureToken', t);
    else store()?.remove('captureToken');
  } catch {
    // App Group 없음
  }
}

export function queueEvent(name: PendingEvent['name'], props: Record<string, unknown> = {}): void {
  try {
    const s = store();
    if (!s) return;
    const list = s.get<PendingEvent[]>('pendingEvents') ?? [];
    list.push({ name, props, client_ts: new Date().toISOString() });
    s.set('pendingEvents', list.slice(-MAX_EVENTS));
  } catch {
    // 이벤트는 잃어도 공유는 계속
  }
}

/** 보내기 전에 읽기만 — 보낸 뒤 dropEvents(n)로 앞에서 n개 지운다 (보내다 실패해도 잃지 않게) */
export function readEvents(): PendingEvent[] {
  try {
    return store()?.get<PendingEvent[]>('pendingEvents') ?? [];
  } catch {
    return [];
  }
}

export function dropEvents(n: number): void {
  try {
    const s = store();
    if (!s || n <= 0) return;
    const rest = (s.get<PendingEvent[]>('pendingEvents') ?? []).slice(n);
    if (rest.length) s.set('pendingEvents', rest);
    else s.remove('pendingEvents');
  } catch {
    // 다음에 다시 보냄
  }
}

export function isAvailable(): boolean {
  return store() !== null;
}
