// 그날 처음 목표를 채운 결과 화면 — 연속 일수가 넘어가고, 오늘 점이 채워진 뒤 줄이 한 칸 밀려 내일 자리가 생긴다
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { RollNumber } from '@/components/RollNumber';
import { useColors } from '@/components/ui';
import { t } from '@/i18n';
import { successHaptic } from '@/lib/haptics';
import { streakDots } from '@/lib/streak-reward';
import { markCelebrated } from '@/lib/use-streak-reward';

/** 점 한 칸 */
const CELL = 30;
const TODAY = 6;

export function StreakRoll({ streak }: { streak: number }) {
  const c = useColors();
  const scale = Math.min(useWindowDimensions().fontScale, 1.3);
  const still = useReducedMotion();
  const [dots] = useState(() => streakDots(streak, new Date()));
  const pos = useSharedValue(0);
  const ink = useSharedValue(1);
  const fill = useSharedValue(0);
  const bump = useSharedValue(1);
  const slide = useSharedValue(0);
  const cell = CELL * scale;

  useEffect(() => {
    pos.value = withDelay(450, withTiming(1, { duration: 550, easing: Easing.bezier(0.3, 1.3, 0.5, 1) }));
    fill.value = withDelay(950, withTiming(1, { duration: 350, easing: Easing.out(Easing.quad) }));
    bump.value = withDelay(950, withSequence(withTiming(1.4, { duration: 210 }), withTiming(1, { duration: 140 })));
    slide.value = withDelay(1650, withTiming(1, { duration: 600, easing: Easing.bezier(0.4, 0, 0.2, 1) }));
    // 울리기 전에 나가면 축하하지 않은 것으로 두고 홈에서 울린다
    const timer = setTimeout(
      () => {
        markCelebrated();
        successHaptic();
      },
      still ? 0 : 1150,
    );
    return () => clearTimeout(timer);
  }, [still, pos, fill, bump, slide]);

  const row = useAnimatedStyle(() => ({ transform: [{ translateX: -slide.value * cell }] }));
  return (
    <View style={[styles.box, { backgroundColor: c.fill }]} accessible accessibilityLabel={t.quiz.result.streakRoll(streak)}>
      <RollNumber from={Math.max(0, streak - 1)} to={streak} size={68 * scale} line={72 * scale} pos={pos} ink={ink} colors={[c.text, c.text]} />
      <View style={[styles.days, { width: cell * 7 }]}>
        <Animated.View style={[styles.row, { width: cell * 8 }, row]}>
          {dots.map((d, i) => (
            <Day key={i} index={i} label={t.quiz.result.weekdays[d.weekday]} filled={d.filled} scale={scale} fill={fill} bump={bump} slide={slide} />
          ))}
        </Animated.View>
      </View>
    </View>
  );
}

function Day({
  index,
  label,
  filled,
  scale,
  fill,
  bump,
  slide,
}: {
  index: number;
  label: string;
  filled: boolean;
  scale: number;
  fill: SharedValue<number>;
  bump: SharedValue<number>;
  slide: SharedValue<number>;
}) {
  const c = useColors();
  const today = index === TODAY;
  // 첫날은 밀려 나가며 사라지고, 내일은 밀려 들어오며 나타난다
  const fade = useAnimatedStyle(() => ({
    opacity: index === 0 ? 1 - slide.value : index === TODAY + 1 ? interpolate(slide.value, [0.3, 1], [0, 1], 'clamp') : 1,
  }));
  const dot = useAnimatedStyle(() => {
    const on = today ? fill.value : filled ? 1 : 0;
    return {
      backgroundColor: interpolateColor(on, [0, 1], [c.fill, c.text]),
      borderColor: interpolateColor(on, [0, 1], [c.ghost, c.text]),
      transform: [{ scale: today ? bump.value : 1 }],
    };
  });
  return (
    <Animated.View style={[styles.day, { width: CELL * scale }, fade]}>
      <Animated.View style={[styles.dot, dot]} />
      <Text
        allowFontScaling={false}
        style={[styles.label, { fontSize: 12 * scale, lineHeight: 16 * scale, color: today ? c.text : c.sub }, today && { fontWeight: '700' }]}
      >
        {label}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 176, paddingVertical: 20, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 12 },
  // 위 여백: 오늘 점이 커질 때 잘리지 않게
  days: { overflow: 'hidden', paddingTop: 5 },
  row: { flexDirection: 'row' },
  day: { alignItems: 'center', gap: 4 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  label: { includeFontPadding: false },
});
