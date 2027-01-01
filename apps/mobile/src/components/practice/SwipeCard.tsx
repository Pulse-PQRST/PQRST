// 카드 연습의 카드 — 뒤집은 뒤 오른쪽으로 밀면 '알아요', 왼쪽으로 밀면 '몰라요'. 아래 버튼을 눌러도 같은 움직임으로 나간다
//   뒤에 남은 카드가 카드 위쪽에 3겹까지 더미로 보인다. 다음 단어가 미리 보이지 않게 빈 카드로 그린다
//   알아요: 초록, 오른쪽으로 빠진다 · 몰라요: 빨강, 왼쪽으로 빠졌다가 더미 맨 뒤로 들어간다. 나머지는 한 칸씩 앞으로 나온다
//   '동작 줄이기'를 켜면 나가는 움직임 없이 바로 다음 카드. 손가락을 따라오는 것은 그대로다
import { type ReactNode, type Ref, useCallback, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { tapHaptic } from '@/lib/haptics';

/** 화면 너비의 이만큼 밀면 넘어간다 */
const PASS = 0.28;
/** 짧게 밀어도 이만큼 빠르면 넘어간다 (px/초). 손이 떨린 것과 구별하려고 최소 거리를 둔다 */
const FLICK = 800;
const FLICK_MIN = 40;
const LEAVE_MS = 190;
const ENTER_MS = 140;
/** 더미에 보이는 겹 수, 한 겹이 위로 나온 높이, 한 겹마다 좁아지는 비율 */
const LAYERS = 3;
const PEEK = 9;
const NARROW = 0.05;
/** 세트를 시작할 때 뒤에서부터 한 겹씩 위에서 내려와 쌓인다 (모두 0.4초쯤) */
const DEAL_STEP_MS = 65;
const DEAL_MS = 190;
const DEAL_FROM = 48;
const OUT = { easing: Easing.out(Easing.quad) };

export interface SwipeCardHandle {
  /** 버튼을 눌렀을 때. 카드가 나간 뒤 onAnswer를 부른다 */
  answer: (knew: boolean) => void;
}

/** 카드마다 key를 바꿔 새로 만든다. enabled: 뒤집은 뒤에만 민다. behind: 뒤에 남은 카드 수. deal: 세트의 첫 카드 */
export function SwipeCard({
  ref,
  enabled,
  behind,
  deal,
  onAnswer,
  children,
}: {
  ref: Ref<SwipeCardHandle>;
  enabled: boolean;
  behind: number;
  deal: boolean;
  onAnswer: (knew: boolean) => void;
  children: ReactNode;
}) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const still = useReducedMotion();
  const pass = width * PASS;
  const x = useSharedValue(0);
  /** 더미가 한 칸 앞으로 나온 정도 (0 → 1) */
  const advance = useSharedValue(0);
  /** '몰라요' 카드가 더미 뒤로 돌아가는 중 */
  const under = useSharedValue(false);
  const enter = useSharedValue(still ? 1 : 0);
  const layers = Math.min(LAYERS, behind);
  /** 놓으면 넘어가는 자리까지 밀었는지. 들어설 때 한 번 진동한다 */
  const ready = useSharedValue(false);
  /** 이미 답했다. 밀면서 버튼을 눌러도 한 번만 */
  const answered = useRef(false);
  /** 나가는 중. 이때 또 밀면 카드가 손가락에 끌려와 움직임이 끊긴다 */
  const leaving = useSharedValue(false);

  useEffect(() => {
    enter.set(deal ? withDelay(layers * DEAL_STEP_MS, withTiming(1, { duration: DEAL_MS, ...OUT })) : withTiming(1, { duration: ENTER_MS, ...OUT }));
    // 나타날 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const leave = useCallback(
    (knew: boolean, haptic: boolean) => {
      if (answered.current) return;
      answered.current = true;
      leaving.set(true);
      if (haptic) tapHaptic();
      if (still) return onAnswer(knew);
      const done = () => {
        'worklet';
        scheduleOnRN(onAnswer, knew);
      };
      const config = { duration: LEAVE_MS, ...OUT };
      if (knew) {
        x.set(withTiming(width * 1.2, config, done));
        advance.set(withTiming(1, config));
        return;
      }
      x.set(
        withTiming(-width * 0.8, config, () => {
          under.set(true);
          x.set(withTiming(0, config));
          advance.set(withTiming(1, config, done));
        }),
      );
    },
    [still, onAnswer, width, x, advance, under, leaving],
  );
  useImperativeHandle(ref, () => ({ answer: (knew) => leave(knew, true) }), [leave]);

  const pan = usePanGesture({
    enabled,
    // 옆으로 밀 때만. 긴 뜻을 위아래로 읽는 스크롤은 그대로 둔다
    activeOffsetX: [-12, 12],
    failOffsetY: [-16, 16],
    onUpdate: (e) => {
      'worklet';
      if (leaving.get()) return;
      x.set(e.translationX);
      const now = Math.abs(e.translationX) >= pass;
      if (now && !ready.get()) scheduleOnRN(tapHaptic);
      ready.set(now);
    },
    onDeactivate: (e) => {
      'worklet';
      if (leaving.get()) return;
      const dx = e.translationX;
      const flicked = Math.abs(dx) >= FLICK_MIN && Math.abs(e.velocityX) >= FLICK && e.velocityX > 0 === dx > 0;
      if (!e.canceled && (Math.abs(dx) >= pass || flicked)) {
        scheduleOnRN(leave, dx > 0, Math.abs(dx) < pass);
      } else {
        x.set(withTiming(0, { duration: LEAVE_MS }));
        ready.set(false);
      }
    },
  });

  const card = useAnimatedStyle(() => {
    // 더미 뒤로 갈 때는 맨 뒤 겹의 자리로
    const depth = under.get() ? advance.get() * layers : 0;
    return {
      opacity: enter.get(),
      zIndex: under.get() ? 0 : LAYERS + 3,
      transform: [
        { translateX: x.get() },
        { translateY: -depth * PEEK - (deal ? (1 - enter.get()) * DEAL_FROM : 0) },
        { rotate: `${(x.get() / width) * 8}deg` },
        { scaleX: 1 - depth * NARROW },
      ],
    };
  });
  // 새 카드의 글이 나타나는 동안, 방금 앞으로 나온 빈 카드를 그 자리에 둔다 (카드째 깜빡이지 않게)
  const blank = useAnimatedStyle(() => ({ opacity: !deal && enter.get() < 1 ? 1 : 0 }));

  return (
    <View style={styles.stack}>
      {/* 한 겹 더 그려 두고, 더미가 앞으로 나올 때 맨 뒤에서 나타나게 한다 */}
      {Array.from({ length: Math.min(LAYERS + 1, behind) }, (_, i) => (
        <Layer key={i} depth={i + 1} advance={advance} dealAfter={deal && !still ? (layers - i - 1) * DEAL_STEP_MS : null} />
      ))}
      <Animated.View pointerEvents="none" style={[styles.layer, { zIndex: LAYERS + 2, backgroundColor: c.bg, borderColor: c.line }, blank]} />
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.fill, card]}>
          {children}
          <Mark x={x} pass={pass} side={1} color={c.success} label={t.practice.know} />
          <Mark x={x} pass={pass} side={-1} color={c.error} label={t.practice.dontKnow} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** 더미의 빈 카드 한 장. depth: 앞에서 몇 번째 뒤 (1부터). dealAfter: 세트를 시작할 때 이만큼 뒤에 쌓인다 */
function Layer({ depth, advance, dealAfter }: { depth: number; advance: SharedValue<number>; dealAfter: number | null }) {
  const c = useColors();
  const dealt = useSharedValue(dealAfter === null ? 1 : 0);
  useEffect(() => {
    if (dealAfter !== null) dealt.set(withDelay(Math.max(0, dealAfter), withTiming(1, { duration: DEAL_MS, ...OUT })));
    // 나타날 때 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => {
    const at = depth - advance.get();
    return {
      opacity: dealt.get() * (depth > LAYERS ? advance.get() : 1),
      transform: [{ translateY: -at * PEEK - (1 - dealt.get()) * DEAL_FROM }, { scaleX: 1 - at * NARROW }],
    };
  });
  return <Animated.View pointerEvents="none" style={[styles.layer, { zIndex: LAYERS + 2 - depth, backgroundColor: c.bg, borderColor: c.line }, style]} />;
}

/** 미는 만큼 진해지는 색(테두리와 옅은 바탕)과 카드 위쪽의 말. 같은 이름의 버튼이 있어 화면 읽기에서는 숨긴다 */
function Mark({ x, pass, side, color, label }: { x: SharedValue<number>; pass: number; side: 1 | -1; color: string; label: string }) {
  const c = useColors();
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, (x.get() * side) / pass)) }));
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.mark, { borderColor: color }, style]}
    >
      <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: 0.08 }]} />
      <View style={[styles.badge, { backgroundColor: color, alignSelf: side > 0 ? 'flex-start' : 'flex-end' }]}>
        <T v="label" maxFontSizeMultiplier={1.5} style={{ color: c.bg }}>
          {label}
        </T>
      </View>
    </Animated.View>
  );
}

// 카드(Questions.tsx의 quizCard)의 아래 여백과 둥근 모서리에 맞춘다
const CARD = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 8, borderRadius: 12 } as const;
const styles = StyleSheet.create({
  stack: { flex: 1, marginTop: LAYERS * PEEK },
  fill: { flex: 1 },
  layer: { ...CARD, borderWidth: 1 },
  mark: { ...CARD, borderWidth: 2, overflow: 'hidden', padding: 18 },
  badge: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
});
