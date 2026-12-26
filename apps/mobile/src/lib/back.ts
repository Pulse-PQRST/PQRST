// Android 하드웨어 뒤로(뒤로 제스처 포함)를 TopBar의 뒤로·취소와 같게 — 안 하면 확인 창 없이 화면이 닫힌다
//   handler가 true를 돌려주면 기본 동작(화면 닫기·앱 나가기)을 막는다. iOS에는 이 버튼이 없어서 아무 일도 안 함
//   RN Modal(Sheet)이 열려 있으면 Modal의 onRequestClose가 먼저 받는다
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler } from 'react-native';

/** 내비게이터 안 화면 — 맨 위(포커스)일 때만 받는다. 위에 다른 화면(뜻 추가 등)이 열리면 그 화면 차례 */
export function useScreenBack(handler: () => boolean) {
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', handler);
      return () => sub.remove();
    }, [handler]),
  );
}

/** 내비게이터 밖(계정 전 온보딩) — 떠 있는 동안 늘 받는다 */
export function useBack(handler: () => boolean) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handler);
    return () => sub.remove();
  }, [handler]);
}

/**
 * 서버 응답을 기다린 뒤 이 화면을 닫는다. 기다리는 사이 사용자가 이미 나갔으면 아무것도 안 하고,
 * 위에 다른 화면이 열려 있으면 이 화면이 다시 맨 위가 됐을 때 닫는다 (바로 router.back()을 부르면 그 화면이 닫힌다)
 */
export function useClose() {
  const focused = useIsFocused();
  const [leave, setLeave] = useState<(() => void) | null>(null);
  useEffect(() => {
    if (leave && focused) leave();
  }, [leave, focused]);
  return useCallback((go: () => void = () => router.back()) => setLeave(() => go), []);
}
