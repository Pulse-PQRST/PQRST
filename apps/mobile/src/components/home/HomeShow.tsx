// 오늘 목표를 채운 뒤 홈에서 마스코트가 노는 모습 — 로고의 따옴표 자리로 들어가거나 거기서 나왔다 돌아간다
//   앱을 켤 때 GREETINGS, 홈으로 돌아올 때 VISITS 중 하나, 로고를 누르면 press → pop. 움직임 계산은 lib/mascot-home.ts
//   머리말이 그린다. 로고 글자, 연속 일수, 체크는 frame을 보고 같이 움직인다 (WakingLogo.tsx, StreakCard.tsx)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';
import Animated, { cancelAnimation, Easing, type SharedValue, useAnimatedReaction, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Mascot, usePose } from '@/components/mascot/Mascot';
import { mascotHeight } from '@/components/mascot/parts';
import { useColors } from '@/components/ui';
import { CAP_TOP, MARK } from '@/components/Wordmark';
import { type Act, ACT_S, HOME_MASCOT, homeFrame, type HomeFrame, PRESS_MS, REST, type Stage } from '@/lib/mascot-home';

const HEIGHT = mascotHeight(HOME_MASCOT);
export const LOGO_SIZE = 22;
/** 로고가 커지는 만큼 카드 위의 자리도 오른쪽으로 간다 */
export const useLogoScale = () => Math.min(useWindowDimensions().fontScale, 1.5);
/** 카드 왼쪽에서 마스코트가 서는 자리까지 */
export const HOME_X = 60;

/** 글자 크기에 견준 높이. 대문자, l, n, i의 점 (Roboto와 SF Bold가 거의 같다) */
const CAP = 0.711;
const STEM = 0.75;
const LOW = 0.54;
const DOT = 0.69;
const DOT_SIZE = 0.17;

type Rect = { x: number; y: number; width: number; height: number };
type Measurable = Pick<ViewInstance, 'measureInWindow'>;
const rectOf = (view: Measurable | null | undefined) =>
  new Promise<Rect | null>((done) => (view ? view.measureInWindow((x, y, width, height) => done({ x, y, width, height })) : done(null)));
const middle = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

/** 자리를 재는 것들 */
function useSpots() {
  const logo = useRef<ViewInstance>(null);
  const mark = useRef<React.ComponentRef<typeof Image>>(null);
  const letters = useRef<(ViewInstance | null)[]>([]);
  const card = useRef<ViewInstance>(null);
  const number = useRef<ViewInstance>(null);
  const check = useRef<ViewInstance>(null);
  return useMemo(() => ({ logo, mark, letters, card, number, check }), []);
}

export function useHomeShow() {
  const still = useReducedMotion();
  const logoScale = useLogoScale();
  const spots = useSpots();
  const run = useSharedValue<{ act: Act; stage: Stage } | null>(null);
  const clock = useSharedValue(0);
  const frame = useDerivedValue(() => (run.value ? homeFrame(run.value.act, clock.value, run.value.stage) : REST));
  const [playing, setPlaying] = useState<Act | null>(null);
  const busy = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef<{ down: boolean; at: number; stage: Stage | null }>({ down: false, at: 0, stage: null });

  const measure = useCallback(async (): Promise<Stage | null> => {
    const { logo, mark, letters, card, number, check } = spots;
    const [l, m, c, n, k, ...abc] = await Promise.all([logo, mark, card, number, check].map((r) => rectOf(r.current)).concat(letters.current.map(rectOf)));
    // 내려 두어 카드가 머리말 뒤로 들어갔으면 나오지 않는다
    if (!l || !m || !c || !n || abc.length !== 6 || c.y < l.y + l.height) return null;
    const size = LOGO_SIZE * logoScale;
    const base = (CAP_TOP + CAP) * size;
    const xs = abc.map((r) => (r ? middle(r).x - l.x : 0));
    return {
      left: -l.x,
      letters: xs,
      capTop: base - CAP * size,
      stemTop: base - STEM * size,
      lowTop: base - LOW * size,
      mark: { x: middle(m).x - l.x, y: middle(m).y - l.y, scale: m.height / HEIGHT },
      dot: { x: xs[4], y: base - DOT * size },
      card: { y: c.y - l.y, right: c.x + c.width - l.x, home: c.x - l.x + HOME_X * logoScale },
      number: middle(n).x - l.x,
      check: k ? { x: middle(k).x - l.x, y: middle(k).y - l.y } : { x: 0, y: 0 },
    };
  }, [spots, logoScale]);

  const stop = useCallback(() => {
    clearTimeout(timer.current);
    if (!busy.current) return;
    busy.current = false;
    cancelAnimation(clock);
    run.set(null);
    setPlaying(null);
  }, [clock, run]);

  const start = useCallback(
    (act: Act, stage: Stage) => {
      const s = ACT_S[act];
      run.set({ act, stage });
      clock.set(0);
      clock.set(withTiming(s, { duration: s * 1000, easing: Easing.linear }));
      setPlaying(act);
      clearTimeout(timer.current);
      // 다 끝나면 frame은 그대로 두고 그림만 로고로 바꾼다. 같이 지우면 따옴표가 한 번 깜빡인다
      timer.current = setTimeout(() => {
        busy.current = false;
        setPlaying(null);
      }, s * 1000 + 60);
    },
    [run, clock],
  );

  /** 나왔으면 true */
  const play = useCallback(
    async (act: Act) => {
      if (still || busy.current) return false;
      busy.current = true;
      const stage = await measure();
      if (!busy.current) return false;
      if (!stage || (act === 'stamp' && !stage.check.x)) {
        busy.current = false;
        return false;
      }
      held.current.stage = stage;
      start(act, stage);
      return true;
    },
    [still, measure, start],
  );

  const letGo = useCallback(() => {
    const { stage, at } = held.current;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => stage && start('pop', stage), Math.max(0, PRESS_MS - (Date.now() - at)));
  }, [start]);
  const pressed = useRef(false);
  const press = useCallback(async () => {
    held.current.down = true;
    if (!(await play('press'))) return;
    pressed.current = true;
    held.current.at = Date.now();
    // 자리를 재는 사이에 손을 뗐다
    if (!held.current.down) {
      pressed.current = false;
      letGo();
    }
  }, [play, letGo]);
  const release = useCallback(() => {
    held.current.down = false;
    if (!pressed.current) return;
    pressed.current = false;
    if (busy.current) letGo();
  }, [letGo]);

  useEffect(() => () => clearTimeout(timer.current), []);
  return { frame, playing, spots, play, stop, press, release };
}
export type HomeShow = ReturnType<typeof useHomeShow>;

/** 로고 안에 둔다. 움직이는 동안만 그린다 */
export function HomeActor({ frame, act }: { frame: SharedValue<HomeFrame>; act: Act }) {
  const c = useColors();
  const pose = usePose();
  const size = LOGO_SIZE * useLogoScale();
  useAnimatedReaction(
    () => frame.value,
    (f) => {
      pose.sx.set(1 + f.squash * 0.85);
      pose.sy.set(1 - f.squash);
      pose.tilt.set(f.tilt);
      pose.lookX.set(f.lookX);
      pose.lookY.set(f.lookY);
      pose.open.set(f.open);
      pose.eyes.set(f.eyes);
    },
  );
  const move = useAnimatedStyle(() => {
    const f = frame.value;
    return { transform: [{ translateX: f.x }, { translateY: f.y }, { rotate: `${f.turn}deg` }, { scale: f.scale }] };
  });
  const window = useAnimatedStyle(() => ({ height: frame.value.clip === null ? SKY * 4 : SKY + frame.value.clip }));
  const dot = useAnimatedStyle(() => {
    const d = frame.value.dot;
    return { transform: [{ translateX: d.x }, { translateY: d.y }, { scale: d.scale }] };
  });
  const r = (DOT_SIZE * size) / 2;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[act === 'rise' && styles.window, act === 'rise' && window]}>
        <Animated.View style={[styles.man, act === 'rise' && { marginLeft: SKY, marginTop: SKY }, move]}>
          <Mascot width={HOME_MASCOT} pose={pose} />
        </Animated.View>
      </Animated.View>
      {act === 'ball' && <Animated.View style={[{ position: 'absolute', left: -r, top: -r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: c.text }, dot]} />}
    </View>
  );
}

/** 마스코트가 나가 있는 동안 비어 있는 따옴표 자리. 로고의 따옴표와 같은 자리에 겹쳐 둔다 */
export function EmptyMark({ frame }: { frame: SharedValue<HomeFrame> }) {
  const c = useColors();
  const size = LOGO_SIZE * useLogoScale();
  const show = useAnimatedStyle(() => ({ opacity: frame.value.ghost }));
  return (
    <Animated.Image
      source={{ uri: MARK }}
      fadeDuration={0}
      style={[{ position: 'absolute', right: 0, top: size * CAP_TOP, width: (size * 0.4 * 84) / 142, height: size * 0.4, tintColor: c.ghost }, show]}
    />
  );
}

/** 가리는 칸이 로고 바깥까지 덮는 만큼 */
const SKY = 200;
const styles = StyleSheet.create({
  man: { position: 'absolute', left: -HOME_MASCOT / 2, top: -HEIGHT / 2 },
  window: { position: 'absolute', left: -SKY, top: -SKY, width: SKY * 3, overflow: 'hidden' },
});
