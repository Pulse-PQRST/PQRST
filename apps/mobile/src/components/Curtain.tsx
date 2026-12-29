// 온보딩에서 홈으로 넘어갈 때 덮는 막 — 바탕색으로 덮고, 화면이 바뀐 뒤 걷어서 홈이 떠오르게 한다
//   '동작 줄이기'를 켜면 바로 바뀐다
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { useColors } from './ui';

const CLOSE_MS = 220;
let set: ((closed: boolean) => void) | null = null;

/** 덮는다. 다 덮으면 끝난다 */
export function closeCurtain(): Promise<void> {
  set?.(true);
  return new Promise((done) => setTimeout(done, CLOSE_MS));
}
export const openCurtain = () => set?.(false);

export function Curtain() {
  const c = useColors();
  const [closed, setClosed] = useState(false);
  const shade = useSharedValue(0);
  useEffect(() => {
    set = setClosed;
    return () => {
      set = null;
    };
  }, []);
  useEffect(() => {
    shade.value = closed
      ? withTiming(1, { duration: CLOSE_MS, easing: Easing.out(Easing.quad) })
      : withDelay(120, withTiming(0, { duration: 450, easing: Easing.out(Easing.quad) })); // 홈이 그려질 틈
  }, [closed, shade]);
  const style = useAnimatedStyle(() => ({ opacity: shade.value }));
  return <Animated.View pointerEvents={closed ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }, style]} />;
}
