// 신고 안내 화면 위쪽 그림 (테스트용) — 안전모를 쓴 마스코트들이 폰에서 나온 벌레를 쫓는다. 움직임 계산은 lib/mascot-bugs.ts
//   마스코트는 한 화면에 한 마리만 두지만 여기만 여럿이다. 신고 손잡이와 함께 빠질 화면이다 (report-context.ts의 REPORT_ON)
//   소품은 그림 파일(assets/bugs)이다. '동작 줄이기'를 켜면 벌레를 막 잡은 모습으로 멈춰 있다
import { useEffect, useRef } from 'react';
import { type ImageSourcePropType, StyleSheet, useColorScheme, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Mascot, usePose } from '@/components/mascot/Mascot';
import { mascotHeight } from '@/components/mascot/parts';
import { useReportTouches } from '@/components/ReportTab';
import { glance, GLANCE_S, HUNT_S, HUNT_STILL, HUNT_W, huntFrame, type HuntFrame, type Prop, type Runner } from '@/lib/mascot-bugs';

// 신고 손잡이와 같은 안전 표지 색 (ReportTab.tsx)
export const HAZARD = '#ffc400';
const BLACK = '#111111';

const ART = {
  light: {
    phone: require('@/assets/bugs/phone_light.png'),
    crate: require('@/assets/bugs/crate_light.png'),
    flag: require('@/assets/bugs/flag_light.png'),
    bug: require('@/assets/bugs/bug_light.png'),
    legs: require('@/assets/bugs/legs_light.png'),
    feelers: require('@/assets/bugs/feelers_light.png'),
    net: require('@/assets/bugs/net_light.png'),
    hammer: require('@/assets/bugs/hammer_light.png'),
    puff: require('@/assets/bugs/puff_light.png'),
  },
  dark: {
    phone: require('@/assets/bugs/phone_dark.png'),
    crate: require('@/assets/bugs/crate_dark.png'),
    flag: require('@/assets/bugs/flag_dark.png'),
    bug: require('@/assets/bugs/bug_dark.png'),
    legs: require('@/assets/bugs/legs_dark.png'),
    feelers: require('@/assets/bugs/feelers_dark.png'),
    net: require('@/assets/bugs/net_dark.png'),
    hammer: require('@/assets/bugs/hammer_dark.png'),
    puff: require('@/assets/bugs/puff_dark.png'),
  },
};
const HAT: ImageSourcePropType = require('@/assets/bugs/hat.png');
const SPARK: ImageSourcePropType = require('@/assets/bugs/spark.png');

/** 그림의 왼쪽 위와 크기. 회전축이 (0, 0)이다 */
type Box = [x: number, y: number, width: number, height: number];
const BOX = {
  phone: [-20, -61, 40, 62],
  crate: [-23, -25, 46, 26],
  flag: [-2, -28, 18, 32],
  bug: [-18, -22, 36, 24],
  legs: [-13, -7, 24, 9],
  feelers: [-4, -12, 12, 14],
  net: [-60, -16, 64, 32],
  hammer: [-9, -31, 18, 34],
  puff: [-37, -9, 22, 11],
  spark: [-17, -14, 34, 18],
} satisfies Record<string, Box>;
const place = ([x, y, width, height]: Box) => ({ position: 'absolute' as const, left: x, top: y, width, height, transformOrigin: [-x, -y, 0] });

type PropName = { [K in keyof HuntFrame]: HuntFrame[K] extends Prop ? K : never }[keyof HuntFrame];
type RunnerName = { [K in keyof HuntFrame]: HuntFrame[K] extends Runner ? K : never }[keyof HuntFrame];

const moveProp = (p: Prop) => {
  'worklet';
  return {
    opacity: p.opacity,
    transform: [{ translateX: p.x }, { translateY: p.y }, { scaleX: p.scale * p.flip }, { scaleY: p.scale }, { rotate: `${p.turn}deg` }],
  };
};

/** scale: 그림 칸(폭 HUNT_W)을 화면에 맞춘 비율. 바닥의 줄 윗선이 이 View의 위쪽이다 */
export function BugHunt({ scale }: { scale: number }) {
  const art = ART[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const still = useReducedMotion();
  const time = useSharedValue(still ? HUNT_STILL : 0);
  useEffect(() => {
    if (still) return;
    time.set(withRepeat(withTiming(HUNT_S, { duration: HUNT_S * 1000, easing: Easing.linear }), -1));
  }, [still, time]);
  const touches = useReportTouches();
  const seen = useRef(touches);
  const since = useSharedValue(0);
  useEffect(() => {
    if (still || seen.current === touches) return;
    seen.current = touches;
    since.set(0);
    since.set(withTiming(GLANCE_S, { duration: GLANCE_S * 1000, easing: Easing.linear }));
  }, [touches, still, since]);
  const frame = useDerivedValue(() => {
    const f = huntFrame(time.value);
    // 소품은 마스코트를 따라 같이 오르내린다
    const react = (m: Runner, i: number, tool?: Prop) => {
      const g = glance(since.value, i);
      m.y -= g.y;
      if (tool) tool.y -= g.y;
      m.squash += g.squash;
      m.lookX += (50 - m.lookX) * g.look;
      m.lookY += (40 - m.lookY) * g.look;
    };
    react(f.net, 0, f.netTool);
    react(f.hammer, 1, f.hammerTool);
    react(f.chaser, 2);
    react(f.chief, 3, f.flag);
    return f;
  });

  const bug = useAnimatedStyle(() => moveProp(frame.value.bug));
  const legs = useAnimatedStyle(() => ({ transform: [{ rotate: `${frame.value.legs}deg` }] }));
  const feelers = useAnimatedStyle(() => ({ transform: [{ rotate: `${frame.value.feelers}deg` }] }));
  const phone = useAnimatedStyle(() => moveProp(frame.value.phone));
  const hole = useAnimatedStyle(() => ({ transform: [{ scale: frame.value.hole }] }));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.stage, { transform: [{ scale }] }]}>
        <Animated.View style={[place(BOX.phone), phone]}>
          <Animated.Image source={art.phone} fadeDuration={0} style={styles.fill} />
          <Animated.View style={[styles.hole, hole]} />
        </Animated.View>
        <Animated.Image source={art.crate} fadeDuration={0} style={[place(BOX.crate), { transform: [{ translateX: 294 }] }]} />
        <Man frame={frame} name="chief" width={24} />
        <Tool frame={frame} name="flag" source={art.flag} box={BOX.flag} />
        <Tool frame={frame} name="puff" source={art.puff} box={BOX.puff} />
        <Animated.View style={[place(BOX.bug), bug]}>
          <Animated.Image source={art.legs} fadeDuration={0} style={[inBug(BOX.legs), legs]} />
          <Animated.Image source={art.feelers} fadeDuration={0} style={[inBug(BOX.feelers, 11, -13), feelers]} />
          <Animated.Image source={art.bug} fadeDuration={0} style={styles.fill} />
        </Animated.View>
        <Tool frame={frame} name="spark" source={SPARK} box={BOX.spark} />
        <Man frame={frame} name="chaser" />
        <Man frame={frame} name="hammer" />
        <Tool frame={frame} name="hammerTool" source={art.hammer} box={BOX.hammer} />
        <Man frame={frame} name="net" />
        <Tool frame={frame} name="netTool" source={art.net} box={BOX.net} />
      </View>
      <Tape />
    </View>
  );
}

/** 벌레 그림 안에서의 자리 */
const inBug = (box: Box, x = 0, y = 0) => ({ ...place(box), left: box[0] + x - BOX.bug[0], top: box[1] + y - BOX.bug[1] });

function Tool({ frame, name, source, box }: { frame: SharedValue<HuntFrame>; name: PropName; source: ImageSourcePropType; box: Box }) {
  const move = useAnimatedStyle(() => moveProp(frame.value[name]));
  return <Animated.Image source={source} fadeDuration={0} style={[place(box), move]} />;
}

/** 안전모를 쓴 마스코트 한 마리 */
function Man({ frame, name, width = 21 }: { frame: SharedValue<HuntFrame>; name: RunnerName; width?: number }) {
  const pose = usePose();
  useAnimatedReaction(
    () => frame.value[name],
    (f) => {
      pose.sx.set(1 + f.squash * 0.85);
      pose.sy.set(1 - f.squash);
      pose.tilt.set(f.tilt);
      pose.lookX.set(f.lookX);
      pose.lookY.set(f.lookY);
      pose.open.set(f.open);
    },
  );
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: frame.value[name].x }, { translateY: frame.value[name].y }] }));
  const u = width / 46.4;
  return (
    <Animated.View style={[{ position: 'absolute', left: -width / 2, top: -mascotHeight(width) }, move]}>
      <Mascot width={width} pose={pose}>
        <Animated.Image source={HAT} fadeDuration={0} style={{ position: 'absolute', left: 0, top: 23 * u, width: 48 * u, height: 24 * u }} />
      </Mascot>
    </Animated.View>
  );
}

/** 노랑과 검정 빗금 줄 */
const STRIPE = 23;
function Tape() {
  return (
    <View style={styles.tape}>
      {Array.from({ length: 50 }, (_, i) => (
        <View key={i} style={[styles.stripe, { left: i * STRIPE }]} />
      ))}
    </View>
  );
}

export const TAPE = 7;
const styles = StyleSheet.create({
  // 가운데 바닥을 축으로 줄인다. 그림은 모두 바닥(0)에서 위로 그린다
  stage: { position: 'absolute', left: '50%', top: 0, marginLeft: -HUNT_W / 2, width: HUNT_W, height: 1, transformOrigin: 'top' },
  fill: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' },
  hole: { position: 'absolute', left: 12, top: 24, width: 16, height: 16, borderRadius: 8, backgroundColor: BLACK },
  tape: { height: TAPE, backgroundColor: HAZARD, overflow: 'hidden' },
  stripe: { position: 'absolute', top: -8, width: 8, height: 23, backgroundColor: BLACK, transform: [{ rotate: '45deg' }] },
});
