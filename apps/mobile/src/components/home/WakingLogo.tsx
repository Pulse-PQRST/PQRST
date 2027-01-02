// 홈의 마스코트 — 오늘 학습 전에는 연속학습 카드 위에서 자고, 목표를 채우고 돌아오면 깨어나 로고로 뛰어올라 따옴표(’)가 된다
//   로고의 ’는 마스코트를 180도 돌린 모양이다. 자는 동안에는 그 자리를 흐리게 비워 둔다
//   채운 뒤에 노는 모습은 HomeShow.tsx
//   자는 모습은 카드와 같이 스크롤되고(SleepingMascot), 깨어난 뒤에는 머리말이 그린다(WakingLogo). 본문은 스크롤 영역 밖에서 잘린다
import { type RefObject, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import Animated, { cancelAnimation, Easing, type SharedValue, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';

import { frames, Mascot, usePose } from '@/components/mascot/Mascot';
import { mascotHeight } from '@/components/mascot/parts';
import { useColors } from '@/components/ui';
import { LINE, Wordmark } from '@/components/Wordmark';
import { HOME_MASCOT as WIDTH, type HomeFrame, PEEK_S, peekFrame } from '@/lib/mascot-home';

import { EmptyMark, HOME_X, HomeActor, type HomeShow, LOGO_SIZE, useLogoScale } from './HomeShow';

const HEIGHT = mascotHeight(WIDTH);
/** 본문이 머리말 아래쪽으로 들어가는 만큼. 카드 위의 마스코트와 떠오르는 z가 스크롤 영역 위에서 잘리지 않게 한다 */
export const HEADER_OVERLAP = 18;
/** z 하나가 떠올라 사라지는 시간. 둘이 번갈아 나온다 */
const Z_MS = 3200;
const ZS = [0, 1];
const ASLEEP = { tilt: -7, open: 0.12 };
/** 로고로 뛰어오르는 때와 걸리는 시간, 포물선 높이 */
const LEAP_AT = 1200;
const LEAP_MS = 460;
const LEAP_HEIGHT = 14;

type Point = { x: number; y: number };
const centerOf = (view: ViewInstance | null, done: (p: Point & { h: number }) => void) =>
  view?.measureInWindow((x, y, w, h) => done({ x: x + w / 2, y: y + h / 2, h }));

/** 연속학습 카드 바로 위, 로고의 따옴표 아래에서 잔다. on: 홈이 보이는 동안만 숨을 쉰다. peek: 앱을 막 켰다. 잠깐 깨서 두리번거리고 다시 잔다 */
export function SleepingMascot({ ref, on, peek }: { ref: RefObject<ViewInstance | null>; on: boolean; peek: boolean }) {
  const pose = usePose(ASLEEP);
  const clock = useSharedValue(0);
  const still = useReducedMotion();
  /** 깨어 있는 동안의 시각(초). 음수면 자고 있다 */
  const up = useSharedValue(-1);
  const hop = useSharedValue(0);
  const zs = useSharedValue(1);
  const [peeking, setPeeking] = useState(false);
  if (peek && on && !still && !peeking) setPeeking(true);
  useEffect(() => {
    if (!peeking) return;
    up.set(0);
    up.set(withTiming(PEEK_S, { duration: PEEK_S * 1000, easing: Easing.linear }));
  }, [peeking, up]);
  useAnimatedReaction(
    () => up.value,
    (t) => {
      if (t < 0) return;
      const f = peekFrame(t, ASLEEP.tilt, ASLEEP.open);
      pose.tilt.set(f.tilt);
      pose.lookX.set(f.lookX);
      pose.open.set(f.open);
      pose.sx.set(1 + f.squash * 0.85);
      hop.set(f.y);
      zs.set(f.z);
      // 숨 쉬기는 sy가 따로 한다. 뛸 때만 여기서 누른다
      if (t < 1.6) pose.sy.set(1 - f.squash);
    },
  );
  const jump = useAnimatedStyle(() => ({ transform: [{ translateY: hop.value }] }));
  const snore = useAnimatedStyle(() => ({ opacity: zs.value }));
  useEffect(() => {
    if (!on || still) return;
    pose.sy.set(withDelay(peeking ? 1700 : 0, withRepeat(withTiming(1.05, { duration: 1600, easing: Easing.inOut(Easing.quad) }), -1, true)));
    clock.set(0);
    clock.set(withRepeat(withTiming(1, { duration: Z_MS, easing: Easing.linear }), -1));
    return () => {
      pose.sy.set(withTiming(1, { duration: 200 }));
      cancelAnimation(clock);
    };
  }, [on, still, peeking, pose, clock]);
  const logoScale = useLogoScale();
  return (
    <View ref={ref} collapsable={false} pointerEvents="none" style={[styles.sleeping, { left: HOME_X * logoScale - WIDTH / 2 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={jump}>
        <Mascot width={WIDTH} pose={pose} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, snore]}>
        {ZS.map((i) => (
          <Z key={i} clock={clock} offset={i / ZS.length} />
        ))}
      </Animated.View>
    </View>
  );
}

/** 머리 옆에서 작게 나와 커지며 떠오르다 사라진다. '동작 줄이기'면 시계가 멈춰 하나만 떠 있다 */
function Z({ clock, offset }: { clock: SharedValue<number>; offset: number }) {
  const c = useColors();
  const float = useAnimatedStyle(() => {
    const u = (clock.value + offset) % 1;
    return {
      opacity: Math.min(1, u / 0.15, (1 - u) / 0.45),
      transform: [{ translateX: 11 * u + 1.5 * Math.sin(u * Math.PI * 3) }, { translateY: -17 * u }, { scale: 0.6 + 0.5 * u }],
    };
  });
  return (
    <Animated.Text allowFontScaling={false} style={[styles.z, { color: c.sub }, float]}>
      z
    </Animated.Text>
  );
}

/**
 * awake: 로고의 따옴표가 채워져 있다 (오늘 목표를 채움)
 * waiting: 앱을 막 켜서 곧 마스코트가 들어온다. 그때까지 따옴표 자리를 비워 둔다
 * wake: 지금 깨어난다. onReady는 머리말이 마스코트를 넘겨받은 때, onLand는 따옴표가 된 때
 */
export function WakingLogo({
  show,
  awake,
  waiting,
  wake,
  sleeper,
  onReady,
  onLand,
}: {
  show: HomeShow;
  awake: boolean;
  waiting: boolean;
  wake: boolean;
  sleeper: RefObject<ViewInstance | null>;
  onReady: () => void;
  onLand: () => void;
}) {
  const c = useColors();
  const still = useReducedMotion();
  const { logo: box, mark, letters } = show.spots;
  const size = LOGO_SIZE * useLogoScale();
  const [path, setPath] = useState<{ from: Point; to: Point; scale: number } | null>(null);

  useEffect(() => {
    if (!wake) return;
    // 움직이지 않거나 자리를 잴 수 없으면 바로 따옴표로
    if (still || !sleeper.current || !mark.current) {
      const timer = setTimeout(onLand);
      return () => clearTimeout(timer);
    }
    let gone = false;
    box.current?.measureInWindow((bx, by) =>
      centerOf(sleeper.current, (from) =>
        mark.current?.measureInWindow((x, y, w, h) => {
          if (gone) return;
          setPath({ from: { x: from.x - bx, y: from.y - by }, to: { x: x + w / 2 - bx, y: y + h / 2 - by }, scale: h / HEIGHT });
        }),
      ),
    );
    return () => {
      gone = true;
    };
  }, [wake, still, sleeper, onLand, box, mark]);

  return (
    <View ref={box} collapsable={false}>
      {/* 장난이라 화면 읽기에는 단추로 알리지 않는다 */}
      <Pressable accessible={false} disabled={!awake || waiting || wake} onPressIn={show.press} onPressOut={show.release} hitSlop={10}>
        <Wordmark size={size} color={c.text} markRef={mark} markColor={show.playing ? 'transparent' : awake && !waiting ? c.text : c.ghost}>
          {LETTERS.map((ch, i) => (
            <View
              key={i}
              collapsable={false}
              ref={(view) => {
                letters.current[i] = view;
              }}
            >
              <Letter frame={show.frame} index={i} size={size} text={show.playing === 'ball' && ch === 'i' ? 'ı' : ch} />
            </View>
          ))}
        </Wordmark>
        {show.playing && <EmptyMark frame={show.frame} />}
      </Pressable>
      {show.playing && <HomeActor frame={show.frame} act={show.playing} />}
      {wake && path && <Leap {...path} onReady={onReady} onLand={onLand} />}
    </View>
  );
}

const LETTERS = [...'Pullin'];

/** 마스코트가 밟거나 튕기면 따로 출렁인다 */
function Letter({ frame, index, size, text }: { frame: SharedValue<HomeFrame>; index: number; size: number; text: string }) {
  const c = useColors();
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: frame.value.letters[index] }] }));
  return (
    <Animated.Text allowFontScaling={false} style={[styles.letter, { color: c.text, fontSize: size, lineHeight: size * LINE }, move]}>
      {text}
    </Animated.Text>
  );
}

/** 깨어나 폴짝 뛰고, 웅크렸다가 로고로 */
function Leap({ from, to, scale, onReady, onLand }: { from: Point; to: Point; scale: number; onReady: () => void; onLand: () => void }) {
  const pose = usePose(ASLEEP);
  const hop = useSharedValue(0);
  // 시간만 흐르고 자리는 아래에서 셈한다. 가로까지 easing을 걸면 꼭대기에서 멈춘 것처럼 보인다
  const leap = useSharedValue(0);
  const pop = useSharedValue(1);

  useEffect(() => {
    onReady();
    const up = Easing.out(Easing.quad);
    const down = Easing.in(Easing.quad);
    pose.open.set(frames([[0, ASLEEP.open], [100, 1], [750, 1], [810, 0.1], [880, 1]]));
    pose.tilt.set(frames([[0, ASLEEP.tilt], [160, 0]]));
    pose.sx.set(frames([[0, 1], [160, 1.12], [300, 0.95], [540, 1], [630, 1.14], [760, 1], [980, 1], [1160, 1.2], [1260, 1]]));
    pose.sy.set(frames([[0, 1], [160, 0.86], [300, 1.07], [540, 1], [630, 0.84], [760, 1], [980, 1], [1160, 0.74], [1260, 1]]));
    // 로고의 따옴표에는 눈이 없다
    pose.eyes.set(frames([[LEAP_AT + LEAP_MS - 100, 1], [LEAP_AT + LEAP_MS, 0]]));
    hop.value = frames([[180, 0], [360, -10, up], [540, 0, down]]);
    leap.value = withDelay(LEAP_AT, withTiming(1, { duration: LEAP_MS, easing: Easing.linear }));
    pop.value = frames([[LEAP_AT + LEAP_MS, 1], [LEAP_AT + LEAP_MS + 110, 1.45], [LEAP_AT + LEAP_MS + 230, 0.92], [LEAP_AT + LEAP_MS + 320, 1]]);
    const timer = setTimeout(onLand, LEAP_AT + LEAP_MS + 340);
    return () => clearTimeout(timer);
  }, [pose, hop, leap, pop, onReady, onLand]);

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const fly = useAnimatedStyle(() => {
    const u = leap.value;
    const turn = u * u * (3 - 2 * u);
    return {
      transform: [
        { translateX: dx * u },
        { translateY: hop.value + dy * u - 4 * LEAP_HEIGHT * u * (1 - u) },
        { rotate: `${180 * turn}deg` },
        { scale: (1 + (scale - 1) * turn) * pop.value },
      ],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.leap, { left: from.x - WIDTH / 2, top: from.y - HEIGHT / 2 }, fly]}>
      <Mascot width={WIDTH} pose={pose} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // zIndex: 카드가 뒤에 그려져 발밑을 덮지 않게
  sleeping: { position: 'absolute', zIndex: 1, bottom: '100%', marginBottom: -1, width: WIDTH, height: HEIGHT },
  z: { position: 'absolute', left: WIDTH + 1, top: 7, fontSize: 11, lineHeight: 13, fontWeight: '700', includeFontPadding: false },
  letter: { fontWeight: '700', includeFontPadding: false },
  leap: { position: 'absolute', width: WIDTH, height: HEIGHT },
});
