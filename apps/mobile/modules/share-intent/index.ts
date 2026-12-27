// Android 공유 받기 (ACTION_SEND text/image, PROCESS_TEXT) — 네이티브는 android/ 아래 Kotlin.
// iOS·웹에는 네이티브 모듈이 없어서 isAvailable=false, 나머지는 아무 일도 안 한다 (iOS 공유는 targets/share).
import { type NativeModule, requireOptionalNativeModule } from 'expo';

export type SharePayload =
  /** truncated: 너무 길어 앞부분만 받았는지. 다시 빌드하지 않은 옛 앱에는 없다 */
  | { kind: 'text'; text: string; via: 'send' | 'process_text'; truncated?: boolean }
  | { kind: 'image'; uri: string; mimeType: string | null; via: 'send' }
  /** 사진을 받지 못함 — 50MB 초과, 또는 읽을 수 없음 */
  | { kind: 'error'; code: 'image_too_large' | 'image_unreadable'; via: 'send' };

type ShareIntentEvents = { onShare: (payload: SharePayload) => void };

declare class ShareIntentNativeModule extends NativeModule<ShareIntentEvents> {
  getInitialShare(): SharePayload | null;
  returnToSourceApp(): void;
  /** 다시 빌드하지 않은 옛 앱에는 없다 */
  deleteImage?(uri: string): void;
  clearImages?(): void;
}

const native = requireOptionalNativeModule<ShareIntentNativeModule>('ShareIntent');

export const isAvailable: boolean = native != null;

/** 앱을 띄운(또는 리스너가 없을 때 들어온) 공유를 한 번만 돌려준다. 두 번째부터는 null. */
export function getInitialShare(): SharePayload | null {
  return native?.getInitialShare() ?? null;
}

/** 이미 떠 있는 앱으로 새 공유가 들어올 때(onNewIntent). 리스너가 있는 동안 온 공유는 getInitialShare에 남지 않는다. */
export function addShareListener(cb: (p: SharePayload) => void): { remove(): void } {
  if (!native) return { remove() {} };
  return native.addListener('onShare', cb);
}

/** 다 쓴 공유 사진을 기기에서 지운다 */
export function deleteImage(uri: string): void {
  native?.deleteImage?.(uri);
}

/** 앱이 기기에 둔 사진 사본을 모두 지운다 (로그아웃) */
export function clearImages(): void {
  native?.clearImages?.();
}

/** 공유한 원래 앱으로 돌아간다 (우리 task를 뒤로 보냄). */
export function returnToSourceApp(): void {
  native?.returnToSourceApp();
}
