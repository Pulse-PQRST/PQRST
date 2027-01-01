// 그날 처음 목표를 채운 결과 화면 — 마스코트가 요일 점을 밟고 와서 공중제비를 돌며 오늘 점이 된다
//   그 순간 연속 일수가 넘어가고, 줄이 한 칸 밀려 내일 자리가 생긴다. 움직임 계산은 lib/mascot-jump.ts
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { Mascot, usePose } from '@/components/mascot/Mascot';
import { ballRise, ballSize, mascotHeight } from '@/components/mascot/parts';
import { RollNumber } from '@/components/RollNumber';
import { useColors } from '@/components/ui';
import { t } from '@/i18n';
import { successHaptic } from '@/lib/haptics';
import { dotPop, dotSink, JUMP_MS, jumpPose, LAND_MS } from '@/lib/mascot-jump';
import { streakDots } from '@/lib/streak-reward';
import { markCelebrated } from '@/lib/use-streak-reward';

/** 점 한 칸 */
const CELL = 30;
const TODAY = 6;
const DOT = 14;
const LABEL_LINE = 16;
const DOT_GAP = 4;
const MASCOT = 18;
/** 숫자와 점 사이. 마스코트가 서 있는 자리 */
const STAGE = 44;
/** 점 줄은 옆으로 밀려 나가는 점을 자르려고 overflow를 숨긴다. 뛰는 마스코트까지 잘리지 않게 숫자 위까지 겹쳐 둔다 */
const HEADROOM = 84;
const BOX_GAP = 12;

export function StreakRoll({ streak }: { streak: number }) {
  const c = useColors();
  const scale = Math.min(useWindowDimensions().fontScale, 1.3);
  const still = useReducedMotion();
  const [dots] = useState(() => streakDots(streak, new Date()));
  const pos = useSharedValue(0);
  const ink = useSharedValue(1);
  const time = useSharedValue(0);
  const slide = useSharedValue(0);
  const cell = CELL * scale;

  useEffect(() => {
    time.value = withTiming(JUMP_MS, { duration: JUMP_MS, easing: Easing.linear });
    pos.value = withDelay(LAND_MS, withTiming(1, { duration: 500, easing: Easing.bezier(0.3, 1.3, 0.5, 1) }));
    slide.value = withDelay(LAND_MS + 800, withTiming(1, { duration: 600, easing: Easing.bezier(0.4, 0, 0.2, 1) }));
    // 울리기 전에 나가면 축하하지 않은 것으로 두고 홈에서 울린다
    const timer = setTimeout(
      () => {
        markCelebrated();
        successHaptic();
      },
      still ? 0 : LAND_MS,
    );
    return () => clearTimeout(timer);
  }, [still, pos, time, slide]);

  const row = useAnimatedStyle(() => ({ transform: [{ translateX: -slide.value * cell }] }));
  return (
    <View style={[styles.box, { backgroundColor: c.fill }]} accessible accessibilityLabel={t.quiz.result.streakRoll(streak)}>
      <RollNumber from={Math.max(0, streak - 1)} to={streak} size={68 * scale} line={72 * scale} pos={pos} ink={ink} colors={[c.text, c.text]} />
      <View style={[styles.days, { width: cell * 7 }]}>
        <Animated.View style={[styles.row, { width: cell * 8 }, row]}>
          {dots.map((d, i) => (
            <Day key={i} index={i} label={t.quiz.result.weekdays[d.weekday]} filled={d.filled} scale={scale} time={time} slide={slide} />
          ))}
          <Tumbler time={time} cell={cell} scale={scale} />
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
  time,
  slide,
}: {
  index: number;
  label: string;
  filled: boolean;
  scale: number;
  time: SharedValue<number>;
  slide: SharedValue<number>;
}) {
  const c = useColors();
  const today = index === TODAY;
  // 첫날은 밀려 나가며 사라지고, 내일은 밀려 들어오며 나타난다
  const fade = useAnimatedStyle(() => ({
    opacity: index === 0 ? 1 - slide.value : index === TODAY + 1 ? interpolate(slide.value, [0.3, 1], [0, 1], 'clamp') : 1,
  }));
  const dot = useAnimatedStyle(() => {
    const on = (today ? time.value >= LAND_MS : filled) ? 1 : 0;
    return {
      backgroundColor: interpolateColor(on, [0, 1], [c.fill, c.text]),
      borderColor: interpolateColor(on, [0, 1], [c.ghost, c.text]),
      transform: [{ translateY: dotSink(index, time.value) }, { scale: today ? dotPop(time.value) : 1 }],
    };
  });
  return (
    <Animated.View style={[styles.day, { width: CELL * scale }, fade]}>
      <Animated.View style={[styles.dot, dot]} />
      <Text
        allowFontScaling={false}
        style={[styles.label, { fontSize: 12 * scale, lineHeight: LABEL_LINE * scale, color: today ? c.text : c.sub }, today && { fontWeight: '700' }]}
      >
        {label}
      </Text>
    </Animated.View>
  );
}

/** 점을 밟고 와서 마지막에 동그랗게 말려 오늘 점이 되는 마스코트. 점이 되면 사라지고 점이 대신한다 */
function Tumbler({ time, cell, scale }: { time: SharedValue<number>; cell: number; scale: number }) {
  const width = MASCOT * scale;
  const height = mascotHeight(width);
  const rise = ballRise(width);
  const toDot = DOT / ballSize(width);
  const pose = usePose();
  useAnimatedReaction(
    () => jumpPose(time.value),
    (p) => {
      pose.sx.set(1 + p.squash * 0.85);
      pose.sy.set(1 - p.squash);
      pose.curl.set(p.curl);
      pose.open.set(1 - 0.88 * p.shut);
      pose.eyes.set(1 - p.eyesGone);
    },
  );
  const move = useAnimatedStyle(() => {
    const p = jumpPose(time.value);
    return {
      opacity: time.value >= LAND_MS ? 0 : 1,
      transform: [
        { translateX: p.dot * cell },
        { translateY: p.y * scale + p.sink * (rise + DOT / 2 - 1) },
        { rotate: `${p.turn}deg` },
        { scale: 1 + (toDot - 1) * p.shrink },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.tumbler,
        { left: (cell - width) / 2, bottom: LABEL_LINE * scale + DOT_GAP + DOT - 1, width, height, transformOrigin: [width / 2, height - rise, 0] },
        move,
      ]}
    >
      <Mascot width={width} pose={pose} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { minHeight: 176, paddingVertical: 20, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: BOX_GAP },
  // 아래 여백: 밟힌 점이 내려갈 때 글자까지 잘리지 않게
  days: { overflow: 'hidden', paddingTop: HEADROOM, marginTop: STAGE - BOX_GAP - HEADROOM },
  row: { flexDirection: 'row' },
  day: { alignItems: 'center', gap: DOT_GAP },
  tumbler: { position: 'absolute' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 2 },
  label: { includeFontPadding: false },
});
