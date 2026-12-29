// 눌러야 할 것을 알려 주는 물결 테두리 (튜토리얼) — 바깥으로 퍼지며 사라지기를 되풀이한다
//   '동작 줄이기'를 켜면 움직이지 않는 테두리로 둔다
import { type ReactNode, useEffect } from 'react';
import { StyleSheet, type StyleProp, View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';

import { useColors } from './ui';

/** 퍼지는 거리와 버튼 모서리 */
const SPREAD = 10;
const RADIUS = 12;

/** on을 꺼도 안의 것은 새로 그리지 않는다 (입력 칸의 키보드가 내려가지 않게) */
export function Pulse({ on = true, style, children }: { on?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const c = useColors();
  const still = useReducedMotion();
  const wave = useSharedValue(0);
  useEffect(() => {
    if (!on || still) return;
    wave.value = 0;
    wave.value = withRepeat(withDelay(500, withTiming(1, { duration: 1000, easing: Easing.out(Easing.quad) })), -1);
    return () => cancelAnimation(wave);
  }, [on, still, wave]);
  const ring = useAnimatedStyle(() => {
    const d = -(still ? 0.4 : wave.value) * SPREAD;
    return { top: d, bottom: d, left: d, right: d, borderRadius: RADIUS - d, opacity: still ? 1 : wave.value === 0 ? 0 : 1 - wave.value };
  });
  return (
    <View style={style}>
      {on && <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: c.text }, ring]} />}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ ring: { position: 'absolute', borderWidth: 2 } });
