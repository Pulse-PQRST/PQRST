// 임시 웹앱의 복습 알림 — 웹푸시 (docs/web-temp-plan.md 3)
//   계획은 앱과 똑같이 notify-plan.ts가 만들고, 기기에 예약하는 대신 서버에 올린다. 보내는 것은 Edge Function push-send
//   iPhone은 홈 화면에 추가한 웹앱에서만 된다 (iOS 16.4부터). Safari에서는 PushManager가 없다
//   서버 준비가 끝나 공개 키(EXPO_PUBLIC_VAPID_KEY)를 넣기 전에는 알림 단계와 설정을 숨긴다
import { makePlan, type NotifyProfile, useRescheduling } from './notify-data';
import type { PlannedNotification } from './notify-plan';
import { supabase } from './supabase';

export { resyncNotifications } from './notify-data';

const PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_KEY || null;

export const NOTIFY_SUPPORTED =
  !!PUBLIC_KEY && typeof Notification !== 'undefined' && 'PushManager' in window && 'serviceWorker' in navigator;

/** 웹은 앱을 보는 중에도 알림이 뜬다. 오는 알림을 띄우지 않으면 브라우저가 구독을 끊는다 */
export function setSolving(_on: boolean) {}

/** 버튼을 누른 그 자리에서 불러야 한다. 아니면 iOS가 창을 띄우지 않는다 */
export async function requestPermission(): Promise<boolean> {
  return NOTIFY_SUPPORTED && (await Notification.requestPermission()) === 'granted';
}

export async function notifyPermission(): Promise<{ granted: boolean; canAsk: boolean; undetermined: boolean }> {
  const now = NOTIFY_SUPPORTED ? Notification.permission : 'denied';
  // 웹은 앱을 열 때 허용 창을 띄울 수 없다. 아직 묻지 않은 것도 꺼진 것으로 보여 준다 (undetermined)
  return { granted: now === 'granted', canAsk: now === 'default', undetermined: false };
}

const keyBytes = () => Uint8Array.from(atob(PUBLIC_KEY!.replaceAll('-', '+').replaceAll('_', '/')), (ch) => ch.charCodeAt(0));
const toBase64Url = (b: ArrayBuffer | null) =>
  b ? btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') : '';

const currentSubscription = async () => (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription() ?? null;

/** 이 기기의 구독. 없거나 서버 키가 바뀌었으면 새로 만든다 */
async function subscribe(): Promise<PushSubscription> {
  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  if (old && toBase64Url(old.options.applicationServerKey) === PUBLIC_KEY) return old;
  await old?.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes() });
}

async function rpc(name: string, args: object): Promise<number | null> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as number | null;
}

// 새로 올리기 시작하면 앞선 것은 다음 await 뒤에 멈춘다 (notifications.ts와 같다)
let generation = 0;

// 구독하기와 끊기는 차례로 한다. 껐다가 바로 켜면 끊는 중인 구독을 서버에 올리게 된다
let last: Promise<unknown> = Promise.resolve();
function inOrder<T>(job: () => Promise<T>): Promise<T> {
  const next = last.then(job, job);
  last = next.catch(() => {});
  return next;
}

async function reschedule(p: NotifyProfile): Promise<number> {
  const mine = ++generation;
  const stale = () => mine !== generation;
  if (!NOTIFY_SUPPORTED) return 0;
  if (!p.settings.enabled) {
    await forgetDevice();
    return 0;
  }
  if (Notification.permission !== 'granted') return 0;
  const plan = await makePlan(p);
  if (stale()) return 0;
  return inOrder(() => (stale() ? Promise.resolve(0) : upload(plan)));
}

async function upload(plan: PlannedNotification[]): Promise<number> {
  const sub = await subscribe();
  await rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: toBase64Url(sub.getKey('p256dh')),
    p_auth: toBase64Url(sub.getKey('auth')),
  });
  const items = plan.map(({ date, title, body, kind, copy }) => ({ at: date.toISOString(), title, body, kind, copy }));
  return (await rpc('sync_push_plan', { p_items: items })) ?? 0;
}

/** 서버에서 이 기기를 지우고 구독을 끊는다. 로그인이 있어야 하므로 로그아웃하기 전에 */
export async function forgetDevice(): Promise<void> {
  generation++;
  if (!NOTIFY_SUPPORTED) return;
  await inOrder(async () => {
    const sub = await currentSubscription();
    if (!sub) return;
    await rpc('delete_push_subscription', { p_endpoint: sub.endpoint });
    await sub.unsubscribe();
  });
}

/** 세션이 없어진 뒤. 구독을 끊으면 서버는 다음에 보낼 때 410을 받고 주소를 지운다 */
export async function clearNotifications(): Promise<void> {
  generation++;
  if (!NOTIFY_SUPPORTED) return;
  await inOrder(async () => (await currentSubscription())?.unsubscribe());
  const shown = (await (await navigator.serviceWorker.getRegistration('/'))?.getNotifications()) ?? [];
  shown.forEach((n) => n.close());
}

export const useNotificationSync = () => useRescheduling(reschedule);
