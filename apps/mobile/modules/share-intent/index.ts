// Android 공유 받기 (ACTION_SEND text/image, PROCESS_TEXT) — 네이티브는 android/ 아래 Kotlin.
// iOS·웹에는 네이티브 모듈이 없어서 isAvailable=false, 나머지는 아무 일도 안 한다 (iOS 공유는 targets/share).
import { type NativeModule, requireOptionalNativeModule } from 'expo';

export type SharePayload =
  | { kind: 'text'; text: string; via: 'send' | 'process_text' }
  | { kind: 'image'; uri: string; mimeType: string | null; via: 'send' };

type ShareIntentEvents = { onShare: (payload: SharePayload) => void };

declare class ShareIntentNativeModule extends NativeModule<ShareIntentEvents> {
  getInitialShare(): SharePayload | null;
  returnToSourceApp(): void;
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

/** 공유한 원래 앱으로 돌아간다 (우리 task를 뒤로 보냄). */
export function returnToSourceApp(): void {
  native?.returnToSourceApp();
}
