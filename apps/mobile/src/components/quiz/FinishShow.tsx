// 추가 학습을 끝낸 결과 화면의 그림 — 마스코트가 네 가지 가운데 하나를 아무거나 보여 준다. 바로 전에 나온 것은 빼고 고른다
//   '동작 줄이기'를 켜면 켜진 체크만 보인다. 움직임 계산은 lib/mascot-finish.ts
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { blink, frames, Mascot, usePose } from '@/components/mascot/Mascot';
import { mascotHeight } from '@/components/mascot/parts';
import { Text } from '@/components/Text';
import { useColors } from '@/components/ui';
import { BADGE, biteAt, finishFrame, LIGHT_MS, pickShow, type Show, SHOW_MS, slipFrame } from '@/lib/mascot-finish';

const HEIGHT = 140;
const WIDTH = 28;
/** 받아먹는 표현 수 */
const MAX_WORDS = 3;

let last: Show | null = null;
function nextShow(hasWords: boolean): Show {
  last = pickShow(Math.random(), last, hasWords);
  return last;
}

/** words: 이번에 본 표현. 앞의 세 개를 받아먹는다 */
export function FinishShow({ words }: { words: string[] }) {
  const c = useColors();
  const still = useReducedMotion();
  // 결과를 보는 동안 다시 그려져도 바뀌지 않게 처음에 한 번만 고른다
  const [{ show, slips }] = useState(() => ({ show: still ? ('stomp' as const) : nextShow(words.length > 0), slips: words.slice(0, MAX_WORDS) }));
  // 화면 좌우 여백 20을 뺀 상자의 절반
  const half = useWindowDimensions().width / 2 - 20;
  const count = slips.length;
  const time = useSharedValue(0);
  const pose = usePose();

  useEffect(() => {
    time.set(withTiming(SHOW_MS[show], { duration: SHOW_MS[show], easing: Easing.linear }));
    if (show !== 'eat') return;
    // 마지막 표현을 삼키며 눈을 감았다가 뜬다. 나가지 않고 남아 있으니 그 뒤로도 가끔 깜빡인다
    const end = biteAt(count - 1);
    pose.open.set(
      withSequence(
        frames([[end - 20, 1], [end + 60, 0.12], [end + 810, 0.12], [end + 900, 1]]),
        withRepeat(frames([[2600, 1], ...blink(2600), [6000, 1], ...blink(6000), [6800, 1]]), -1),
      ),
    );
  }, [time, show, count, pose]);

  const frame = useDerivedValue(() => finishFrame(show, time.value, half, count));
  useAnimatedReaction(
    () => frame.value,
    (f) => {
      pose.sx.set(f.sx);
      pose.sy.set(f.sy);
      pose.tilt.set(f.tilt);
      pose.lookX.set(f.lookX);
      pose.lookY.set(f.lookY);
      if (show !== 'eat') pose.open.set(f.open);
    },
  );
  const sway = useAnimatedStyle(() => ({
    transform: [{ translateX: frame.value.swayX }, { translateY: frame.value.swayY }, { rotate: `${frame.value.sway}deg` }],
  }));
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: frame.value.x }, { translateY: frame.value.y }] }));
  const badge = useAnimatedStyle(() => {
    const f = frame.value;
    const on = time.value >= LIGHT_MS[show];
    return {
      borderColor: on ? c.success : c.ghost,
      backgroundColor: on ? c.successBg : c.fill,
      transform: [{ translateX: f.badgeX }, { translateY: f.badgeY }, { rotate: `${f.turn}rad` }, { scale: f.pop }],
    };
  });
  const ink = useAnimatedStyle(() => ({ backgroundColor: time.value >= LIGHT_MS[show] ? c.success : c.ghost }));
  const string = useAnimatedStyle(() => ({ transform: [{ scaleY: frame.value.string }] }));

  return (
    <View
      style={[styles.box, { backgroundColor: c.fill }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[styles.sway, sway]}>
        {show === 'balloon' && <Animated.View style={[styles.string, { backgroundColor: c.line }, string]} />}
        {show !== 'eat' && (
          <Animated.View style={[styles.badge, badge]}>
            {/* Android의 체크 아이콘은 글꼴이라 칸 왼쪽 위에 붙는다. 원 한가운데에 맞게 막대 두 개로 그린다 */}
            <View style={styles.check}>
              <Animated.View style={[styles.stroke, styles.short, ink]} />
              <Animated.View style={[styles.stroke, styles.long, ink]} />
            </View>
          </Animated.View>
        )}
        {show === 'eat' && slips.map((word, i) => <Slip key={i} word={word} index={i} time={time} />)}
        <Animated.View style={[styles.mascot, move]}>
          <Mascot width={WIDTH} pose={pose} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** 배운 표현을 적은 형광 쪽지 */
function Slip({ word, index, time }: { word: string; index: number; time: SharedValue<number> }) {
  const c = useColors();
  const fly = useAnimatedStyle(() => {
    const f = slipFrame(time.value, index);
    return { opacity: f.opacity, transform: [{ translateX: f.x }, { translateY: f.y }, { rotate: `${f.tilt}deg` }, { scale: f.scale }] };
  });
  return (
    <Animated.View style={[styles.slipRow, fly]}>
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.slip, { backgroundColor: c.highlight, color: c.onHighlight }]}>
        {word}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { height: HEIGHT, borderRadius: 12, overflow: 'hidden' },
  // 풍선은 위쪽을 축으로 흔들린다
  sway: { ...StyleSheet.absoluteFill, transformOrigin: 'top' },
  badge: {
    position: 'absolute',
    left: '50%',
    bottom: 0,
    marginLeft: -BADGE / 2,
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: { width: 28, height: 28 },
  stroke: { position: 'absolute', height: 3.5, borderRadius: 1.75 },
  short: { width: 11.75, left: 2.9, top: 15.75, transform: [{ rotate: '45deg' }] },
  long: { width: 20, left: 7.2, top: 12.55, transform: [{ rotate: '-47.9deg' }] },
  string: { position: 'absolute', left: '50%', marginLeft: 5, bottom: 57, width: 2, height: 18, transformOrigin: 'top' },
  mascot: { position: 'absolute', left: '50%', bottom: 0, marginLeft: -WIDTH / 2, width: WIDTH, height: mascotHeight(WIDTH) },
  slipRow: { position: 'absolute', left: 0, right: 0, bottom: 38, alignItems: 'center' },
  slip: { maxWidth: 120, paddingHorizontal: 8, paddingVertical: 2, fontSize: 13, lineHeight: 18, fontWeight: '700' },
});
