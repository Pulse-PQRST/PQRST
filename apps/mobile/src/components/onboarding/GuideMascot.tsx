// 튜토리얼의 마스코트 — 첫 인사(HelloMascot)와 장면마다 말풍선 옆에서 안내하는 모습(GuideMascot)
//   큰 움직임이 끝나면 숨을 쉬고, 깜빡이고, 가끔 고개를 들어 사용자를 본다 (rest)
//   '동작 줄이기'를 켜면 제자리에 서서 누를 곳만 본다
import { type ComponentRef, type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { type Image, StyleSheet, View, type ViewInstance } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { blink, type Frame, frames, Mascot, type Pose, usePose } from '@/components/mascot/Mascot';
import { mascotHeight } from '@/components/mascot/parts';
import { HELLO_END, helloFrame } from '@/lib/mascot-hello';

const HELLO = 30;
const GUIDE = 22;

/** 발이 닿은 자리(창 기준)와 폭 */
export type Place = { x: number; y: number; width: number };
/** 선 자리를 알리고, 바로 전에 섰던 자리를 받는다 */
export type OnPlace = (to: Place) => Place | null;
export type Look = { x: number; y: number };
/** 할 때마다 새 객체로 준다. 같은 반응을 이어서 해도 다시 움직인다 */
export type Act = { kind: 'nod' | 'puzzled' };

/** 쉬는 움직임 한 바퀴. 깜빡이는 사이를 다르게 해서 기계처럼 보이지 않게 */
const REST_MS = 16000;
const loop = (list: Frame[]) => withRepeat(frames([...list, [REST_MS, list[list.length - 1][1]]]), -1);
const BLINKS = [900, 3500, 7800, 8080, 10400, 12900, 15200].flatMap((at): Frame[] => [[at, 1], ...blink(at)]);
/** 두 번 고개를 든다 */
const glance = (rest: number, first: number, second: number): Frame[] => [
  [4600, rest], [4850, first], [5900, first], [6150, rest],
  [11400, rest], [11650, second], [12600, second], [12850, rest],
];

const breathe = () => withRepeat(withTiming(1.03, { duration: 1600, easing: Easing.inOut(Easing.quad) }), -1, true);
const lookAround = (pose: Pose, look: Look) => {
  pose.lookX.set(withSequence(withTiming(look.x, { duration: 150 }), loop(glance(look.x, -10, 14))));
  pose.lookY.set(withSequence(withTiming(look.y, { duration: 150 }), loop(glance(look.y, -14, -14))));
};

/** 로고의 따옴표 자리(mark)에서 깨어나 글 위로 뛰어내려 인사한다. 글을 감싼 View 안에 둔다 */
export function HelloMascot({ mark, onPlace }: { mark: RefObject<ComponentRef<typeof Image> | null>; onPlace: OnPlace }) {
  const still = useReducedMotion();
  const pose = usePose({ lookY: still ? 44 : 0 });
  const slot = useRef<ViewInstance>(null);
  const time = useSharedValue(still ? HELLO_END : 0);
  /** 선 자리에서 따옴표까지의 거리와 따옴표의 크기. 재기 전에는 보이지 않는다 */
  const logo = useSharedValue({ x: 0, y: 0, scale: 1, ready: false });

  useLayoutEffect(() => {
    slot.current?.measureInWindow((x, y, w, h) => {
      onPlace({ x: x + w / 2, y: y + h, width: HELLO });
      mark.current?.measureInWindow((mx, my, mw, mh) =>
        logo.set({ x: mx + mw / 2 - x - w / 2, y: my + mh / 2 - y - h / 2, scale: mh / h, ready: true }),
      );
    });
  }, [mark, onPlace, logo]);
  useEffect(() => {
    if (still) return;
    time.set(withTiming(HELLO_END, { duration: HELLO_END, easing: Easing.linear }));
    const timer = setTimeout(() => {
      pose.sy.set(breathe());
      pose.open.set(loop(BLINKS));
      pose.tilt.set(loop(glance(0, 5, -5)));
      lookAround(pose, { x: 0, y: 44 });
    }, HELLO_END + 100);
    return () => clearTimeout(timer);
  }, [still, time, pose]);

  useAnimatedReaction(
    () => time.value,
    (now) => {
      const f = helloFrame(now);
      pose.sx.set(1 + f.squash * 0.85);
      pose.sy.set(1 - f.squash);
      pose.tilt.set(f.tilt);
      pose.open.set(f.open);
      pose.eyes.set(f.eyes);
      pose.lookY.set(f.lookY);
    },
  );
  const move = useAnimatedStyle(() => {
    const f = helloFrame(time.value);
    const { x, y, scale, ready } = logo.value;
    return {
      opacity: ready ? 1 : 0,
      transform: [
        { translateX: x * (1 - f.go) },
        { translateY: y * (1 - f.go) - f.lift },
        { rotate: `${f.turn}deg` },
        { scale: scale + (1 - scale) * f.grow },
      ],
    };
  });
  return (
    <View ref={slot} collapsable={false} pointerEvents="none" style={styles.hello}>
      <Animated.View style={move}>
        <Mascot width={HELLO} pose={pose} />
      </Animated.View>
    </View>
  );
}

const HOP_AT = 120;
const HOP_MS = 520;
/** 말풍선 옆에 내려앉는 때 */
export const GUIDE_LAND = HOP_AT + HOP_MS;
const LANDED = GUIDE_LAND + 300;

/** 말풍선 왼쪽. 앞 장면에서 섰던 자리에서 뛰어온다. nudge: 한동안 누르지 않으면 작게 콩콩한다 */
export function GuideMascot({ scene, look, act, nudge, onPlace }: { scene: string; look: Look; act?: Act; nudge: boolean; onPlace: OnPlace }) {
  const still = useReducedMotion();
  const { x, y } = look;
  const pose = usePose({ lookX: x, lookY: y });
  const slot = useRef<ViewInstance>(null);
  const go = useSharedValue(0);
  const from = useSharedValue({ x: 0, y: 0, scale: 1, height: 0, ready: false });
  const bounce = useSharedValue(0);
  /** 뒤로 갔다 왔을 때 전에 한 반응을 되풀이하지 않게 */
  const old = useRef(act);

  useLayoutEffect(() => {
    slot.current?.measureInWindow((left, top, w, h) => {
      const to = { x: left + w / 2, y: top + h, width: GUIDE };
      const last = onPlace(to) ?? to;
      const dx = last.x - to.x;
      from.set({ x: dx, y: last.y - to.y, scale: last.width / GUIDE, height: Math.abs(dx) > 40 ? 44 : 20, ready: true });
      go.set(still ? 1 : withDelay(HOP_AT, withTiming(1, { duration: HOP_MS, easing: Easing.linear })));
    });
  }, [onPlace, from, go, still]);

  // 뛰어와 내려앉고 나서, 또는 반응하고 나서 쉰다
  useEffect(() => {
    if (still) return;
    const then = (first: Frame[], rest: ReturnType<typeof loop>) => withSequence(frames(first), rest);
    if (act && act !== old.current) {
      const nod = act.kind === 'nod';
      pose.sx.set(frames(nod ? [[100, 1], [200, 1.12], [340, 0.97], [460, 1.12], [600, 0.97], [720, 1]] : [[200, 1]]));
      pose.sy.set(then(nod ? [[100, 1], [200, 0.84], [340, 1.05], [460, 0.84], [600, 1.05], [720, 1]] : [[200, 1]], breathe()));
      pose.tilt.set(then(nod ? [[200, 0]] : [[100, 0], [360, -13], [1100, -13], [1360, 0]], loop(glance(0, 5, -5))));
      pose.open.set(then([[100, 1]], loop(BLINKS)));
      return;
    }
    const bow = scene === 'library';
    pose.sx.set(frames([[30, 1], [90, 1.1], [200, 0.95], [620, 1], [700, 1.14], [820, 0.97], [LANDED, 1]]));
    pose.sy.set(then([[30, 1], [90, 0.86], [200, 1.06], [620, 1], [700, 0.84], [820, 1.04], [LANDED, 1]], breathe()));
    pose.tilt.set(then(bow ? [[1000, 0], [1220, 21], [1500, 21], [1760, 0]] : [[LANDED, 0]], loop(glance(0, 5, -5))));
    pose.open.set(then(bow ? [[1020, 1], [1160, 0.1], [1540, 0.1], [1680, 1]] : [[LANDED, 1]], loop(BLINKS)));
  }, [act, scene, still, pose]);

  useEffect(() => {
    if (still) {
      pose.lookX.set(x);
      pose.lookY.set(y);
    } else lookAround(pose, { x, y });
  }, [x, y, still, pose]);

  useEffect(() => {
    bounce.set(nudge && !still ? loop([[6900, 0], [7020, -6], [7140, 0], [7260, -6], [7380, 0]]) : withTiming(0, { duration: 100 }));
  }, [nudge, act, still, bounce]);

  const move = useAnimatedStyle(() => hopStyle(go, from, bounce));
  return (
    <View ref={slot} collapsable={false} pointerEvents="none" style={styles.guide}>
      <Animated.View style={[styles.feet, move]}>
        <Mascot width={GUIDE} pose={pose} />
      </Animated.View>
    </View>
  );
}

/** 앞으로는 일정한 속도로 가고 위아래만 중력을 받는다 */
const hopStyle = (go: SharedValue<number>, from: SharedValue<Look & { scale: number; height: number; ready: boolean }>, bounce: SharedValue<number>) => {
  'worklet';
  const u = go.value;
  const f = from.value;
  return {
    opacity: f.ready ? 1 : 0,
    transform: [
      { translateX: f.x * (1 - u) },
      { translateY: f.y * (1 - u) - 4 * f.height * u * (1 - u) + bounce.value },
      { scale: 1 + (f.scale - 1) * (1 - u) },
    ],
  };
};

const styles = StyleSheet.create({
  // 글자 줄의 빈 윗부분만큼 내려와 글자 가까이 선다
  hello: { position: 'absolute', left: '50%', marginLeft: -HELLO / 2, bottom: '100%', marginBottom: -6, width: HELLO, height: mascotHeight(HELLO) },
  // 말풍선 꼬리가 얼굴을 가리키는 높이
  //   zIndex: 뛰는 동안 말풍선에 가리지 않게
  guide: { zIndex: 1, width: GUIDE, height: mascotHeight(GUIDE), marginBottom: 9 },
  feet: { transformOrigin: 'bottom' },
});
