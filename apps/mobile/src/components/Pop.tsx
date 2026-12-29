// 나타날 때 한 번 움직이는 것 — 통통 튀는 체크(Pop), 아래에서 올라오는 글(Rise). '동작 줄이기'를 켜면 바로 제자리에 있다
import { type ReactNode, useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';

/** 작게 시작해 크게 튀었다가 앉는다 (약 0.46초) */
export function Pop({ children }: { children: ReactNode }) {
  const scale = useSharedValue(0);
  const turn = useSharedValue(-25);
  useEffect(() => {
    scale.value = withSequence(
      withTiming(1.55, { duration: 205, easing: Easing.out(Easing.quad) }),
      withTiming(0.86, { duration: 105 }),
      withTiming(1.08, { duration: 80 }),
      withTiming(1, { duration: 70 }),
    );
    turn.value = withSequence(withTiming(6, { duration: 205 }), withTiming(0, { duration: 105 }));
  }, [scale, turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }, { rotate: `${turn.value}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** x, y: 처음에 얼마나 떨어져 있는지 */
export function Rise({
  children,
  style,
  delay = 100,
  duration = 260,
  x = 0,
  y = 8,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  delay?: number;
  duration?: number;
  x?: number;
  y?: number;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.quad) }));
  }, [t, delay, duration]);
  const rise = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateX: (1 - t.value) * x }, { translateY: (1 - t.value) * y }] }));
  return <Animated.View style={[style, rise]}>{children}</Animated.View>;
}
