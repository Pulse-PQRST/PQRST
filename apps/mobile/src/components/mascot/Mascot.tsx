// 마스코트 — 로고의 따옴표에 눈을 붙인 것. 몸 눌림·기울기, 눈길·깜빡임, 꼬리 말기를 값으로 받아 그린다
//   크기: 퀴즈 20, 홈과 결과 화면 18, 튜토리얼 22(첫 인사 30), 빈 화면과 공유 화면 28. 한 화면에 한 마리만 둔다
//   장식이라 화면 읽기에서는 뺀다. '동작 줄이기'를 켜면 withTiming이 바로 끝 모습이 된다
import { type ReactNode, useEffect, useMemo } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type EasingFunction,
  type EasingFunctionFactory,
  makeMutable,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useColors } from '@/components/ui';

import { eyeShift, partStyles, TAIL } from './parts';

const SOFT = Easing.inOut(Easing.quad);

/** 정해진 때마다 정해진 값으로. [ms, 값, 그 값까지 가는 easing] */
export type Frame = [number, number, (EasingFunction | EasingFunctionFactory)?];
export const frames = (list: Frame[]) => {
  const steps = list.map(([at, v, easing = SOFT], i) => withTiming(v, { duration: i ? at - list[i - 1][0] : at, easing }));
  return withSequence(...steps);
};

export type Pose = {
  sx: SharedValue<number>;
  sy: SharedValue<number>;
  /** 기울기(도) */
  tilt: SharedValue<number>;
  /** 눈길. parts.ts의 그림 칸 기준 */
  lookX: SharedValue<number>;
  lookY: SharedValue<number>;
  /** 1이면 뜬 눈, 0.1이면 감은 눈 */
  open: SharedValue<number>;
  /** 1이면 꼬리가 몸속으로 말려 들어간다 */
  curl: SharedValue<number>;
  /** 감은 눈까지 사라지게 (0이면 없음) */
  eyes: SharedValue<number>;
};

export function usePose(start: { tilt?: number; lookX?: number; lookY?: number; open?: number } = {}): Pose {
  const { tilt = 0, lookX = 0, lookY = 0, open = 1 } = start;
  const pose = useMemo(
    () => ({
      sx: makeMutable(1),
      sy: makeMutable(1),
      tilt: makeMutable(tilt),
      lookX: makeMutable(lookX),
      lookY: makeMutable(lookY),
      open: makeMutable(open),
      curl: makeMutable(0),
      eyes: makeMutable(1),
    }),
    // 처음 모습만 쓴다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => () => Object.values(pose).forEach(cancelAnimation), [pose]);
  return pose;
}

/** children: 몸과 같이 눌리고 기우는 것 (안전모) */
export function Mascot({ width, pose, style, children }: { width: number; pose: Pose; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const c = useColors();
  const parts = partStyles(width, c.text, c.bg);
  const body = useAnimatedStyle(() => ({
    transform: [{ rotate: `${pose.tilt.value}deg` }, { scaleX: pose.sx.value }, { scaleY: pose.sy.value }],
  }));
  const tail = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.7 * pose.curl.value }] }));
  const eyes = useAnimatedStyle(() => ({
    transform: [
      { translateX: eyeShift(width, pose.lookX.value) },
      { translateY: eyeShift(width, pose.lookY.value) },
      { scaleX: pose.eyes.value },
      { scaleY: pose.open.value },
    ],
  }));
  return (
    <View style={style} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[parts.box, { transformOrigin: 'bottom' }, body]}>
        <Animated.Image source={{ uri: TAIL }} fadeDuration={0} style={[parts.tail, tail]} />
        <View style={parts.ball} />
        <Animated.View style={[parts.eyes, eyes]}>
          <View style={parts.eyeLeft} />
          <View style={parts.eyeRight} />
        </Animated.View>
        {children}
      </Animated.View>
    </View>
  );
}

/** at에 감기 시작해 0.19초 만에 다시 뜬다 */
export const blink = (at: number): Frame[] => [[at + 80, 0.1], [at + 190, 1]];

/** 두리번거리고 쉬는 한 바퀴. 아래 세 움직임이 모두 이 길이라야 서로 어긋나지 않는다 */
const LOOK_MS = 4600;

/** 빈 화면 — 두리번거리고 깜빡, 잠깐 쉬다가 또 깜빡하기를 되풀이한다. on: 화면이 보이는 동안만 */
export function LookingMascot({ on, width = 28 }: { on: boolean; width?: number }) {
  const pose = usePose();
  const still = useReducedMotion();
  useEffect(() => {
    if (!on || still) return;
    const loop = (list: Frame[]) => withRepeat(frames([...list, [LOOK_MS, list[list.length - 1][1]]]), -1);
    // 눈이 먼저 가고 몸은 0.03초 뒤에 같은 빠르기로 따라 기운다. 눈은 0.25초에 옮긴다. 0.16초는 휙휙 젓는 것 같고 0.5초는 굼떠 보였다
    pose.lookX.set(loop([[300, 0], [550, -42], [1000, -42], [1350, 42], [1800, 42], [2050, 0]]));
    pose.tilt.set(loop([[330, 0], [580, -4.5], [1030, -4.5], [1380, 4.5], [1830, 4.5], [2080, 0]]));
    pose.open.set(loop([[2300, 1], ...blink(2300), [3700, 1], ...blink(3700)]));
    return () => {
      pose.lookX.set(withTiming(0, { duration: 150 }));
      pose.tilt.set(withTiming(0, { duration: 150 }));
      pose.open.set(withTiming(1, { duration: 150 }));
    };
  }, [on, still, pose]);
  return <Mascot width={width} pose={pose} />;
}

/** reading: 채점을 기다리며 내 문장을 읽는다 */
export type QuizMood = 'idle' | 'reading' | 'right' | 'wrong';
export const QUIZ_MASCOT = 20;
/** 입력창 바로 위 줄의 글이 마스코트 아래로 들어가지 않게 비우는 폭 */
export const QUIZ_MASCOT_ROOM = QUIZ_MASCOT + 20;
const LOOK = { x: -54, y: 34 };

/** 입력창 윗선 오른쪽 끝에 앉아 내 답을 내려다본다. 맞으면 끄덕이고 틀리면 갸웃한다. 입력창을 감싼 View 안에 둔다 (zIndex: 테두리가 발밑을 덮지 않게) */
export function QuizMascot({ mood }: { mood: QuizMood }) {
  const pose = usePose({ lookX: LOOK.x, lookY: LOOK.y });
  const still = useReducedMotion();
  useEffect(() => {
    if (mood === 'wrong') {
      // 실망한 얼굴 대신 고개만 기울인다. '동작 줄이기'에서도 살짝 기운 채로 남는다
      pose.tilt.set(frames([[100, 0], [360, -13], [1100, -13], [1360, -5]]));
    }
    if (still) return;
    if (mood === 'reading') {
      pose.lookY.set(withTiming(44, { duration: 200 }));
      pose.lookX.set(withSequence(
        withTiming(-84, { duration: 200 }),
        withRepeat(withSequence(withTiming(4, { duration: 800 }), withTiming(4, { duration: 150 }), withTiming(-84, { duration: 150 })), -1),
      ));
      return;
    }
    if (mood === 'right') {
      pose.sx.set(frames([[100, 1], [200, 1.12], [340, 0.97], [460, 1.12], [600, 0.97], [720, 1]]));
      pose.sy.set(frames([[100, 1], [200, 0.84], [340, 1.05], [460, 0.84], [600, 1.05], [720, 1]]));
      pose.lookX.set(frames([[100, LOOK.x], [200, -30], [340, -40], [460, -30], [660, LOOK.x]]));
      pose.lookY.set(frames([[100, LOOK.y], [200, 70], [340, -20], [460, 70], [660, LOOK.y]]));
    } else {
      pose.lookX.set(withTiming(LOOK.x, { duration: 100 }));
      pose.lookY.set(withTiming(LOOK.y, { duration: 100 }));
    }
  }, [mood, still, pose]);
  // 반응이 끝날 때 한 번, 그 뒤로도 가끔 깜빡인다. 간격을 다르게 해서 기계처럼 보이지 않게
  useEffect(() => {
    if (still) return;
    const again = withRepeat(frames([[2600, 1], ...blink(2600), [6000, 1], ...blink(6000), [6800, 1]]), -1);
    const first = mood === 'right' ? 1200 : mood === 'wrong' ? 600 : 0;
    pose.open.set(first ? withSequence(frames([[first, 1], ...blink(first)]), again) : again);
  }, [mood, still, pose]);
  return <Mascot width={QUIZ_MASCOT} pose={pose} style={{ position: 'absolute', zIndex: 1, right: 18, bottom: '100%', marginBottom: -1 }} />;
}
