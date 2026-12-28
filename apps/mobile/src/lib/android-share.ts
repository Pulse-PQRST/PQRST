// Android 공유 받기: 다른 앱의 공유 시트(텍스트·사진 한 장)와 텍스트 선택 메뉴 'Pullin’에 저장'(PROCESS_TEXT)
//   네이티브는 modules/share-intent (ShareReceiverActivity → MainActivity singleTask). 받은 내용은 여기 잠깐 두고 /share 화면을 띄운다
//   /share가 보내면 returnToSourceApp()으로 원래 앱에 돌아감. iOS는 공유 확장(targets/share)이라 여기선 아무것도 안 함
import { router } from 'expo-router';
import { useEffect } from 'react';

import { addShareListener, getInitialShare, isAvailable, type SharePayload } from '../../modules/share-intent';

export type { SharePayload };
export { clearImages, deleteImage, returnToSourceApp } from '../../modules/share-intent';

let pending: SharePayload | null = null;

/** /share 화면이 한 번 꺼내 감 */
export function takePendingShare(): SharePayload | null {
  const p = pending;
  pending = null;
  return p;
}

function open(p: SharePayload) {
  pending = p;
  // 앱이 막 떠서 내비게이터가 준비되기 전이면 push가 무시됨 → 잠깐 뒤에
  setTimeout(() => router.push('/share'), 300);
}

/** 온보딩 뒤 루트에서 — 앱을 띄운 공유 + 떠 있는 동안 들어온 공유 */
export function useAndroidShare() {
  useEffect(() => {
    if (!isAvailable) return;
    const first = getInitialShare();
    if (first) open(first);
    const sub = addShareListener(open);
    return () => sub.remove();
  }, []);
}
