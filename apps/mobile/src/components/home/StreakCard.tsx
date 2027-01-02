// 홈의 연속학습 카드 — 풀기 전에는 숫자가 회색, 오늘 목표를 채우면 진해지고 '16일' 아래쪽에 형광펜을 긋는다
//   학습하고 홈에 처음 돌아왔을 때 하루 한 번 숫자가 넘어간다 (use-streak-reward.ts)
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Pop } from '@/components/Pop';
import { RollNumber } from '@/components/RollNumber';
import { Card, Icon, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { localDate } from '@/lib/dates';
import { successHaptic, tapHaptic } from '@/lib/haptics';
import { currentStreak, studiedOn } from '@/lib/streak';
import { takeCelebrated, type StreakReward } from '@/lib/use-streak-reward';

import type { HomeShow } from './HomeShow';

const SIZE = 36;
const LINE = 42;
/** 숫자가 앉는 때. 진동, '오늘 달성!', 형광펜이 여기에 맞춘다 */
const LAND_MS = 400;

/** reward: 홈이 로고의 마스코트와 같이 쓴다. sleeper: 카드 위에서 자는 마스코트. show: 채운 뒤에 마스코트가 숫자와 체크를 건드린다 */
export function StreakCard({
  reward,
  streakDays,
  lastStudyDate,
  sleeper,
  show,
}: {
  reward: StreakReward;
  streakDays: number;
  lastStudyDate: string | null;
  sleeper: ReactNode;
  show: HomeShow;
}) {
  const today = localDate();
  const streak = currentStreak(streakDays, lastStudyDate, today);
  const { loading, due, play } = reward;
  const met = !due && studiedOn(lastStudyDate, today);
  const { card } = show.spots;
  return (
    <View ref={card} collapsable={false}>
      {sleeper}
      <Body
        // 보상이 아닌데 바뀌면(날이 바뀜) 움직이지 않고 새로 그린다
        key={due ?? String(met)}
        from={due ? Math.max(0, streak - 1) : streak}
        streak={streak}
        met={met}
        play={play}
        hidden={loading}
        show={show}
      />
    </View>
  );
}

/** met: 처음부터 채운 모습 / play: from → streak으로 넘어가며 채운다 */
function Body({ from, streak, met, play, hidden, show }: { from: number; streak: number; met: boolean; play: boolean; hidden: boolean; show: HomeShow }) {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  const still = useReducedMotion();
  const scale = Math.min(fontScale, 1.5);
  const stacked = fontScale > 1.3;
  const [landed, setLanded] = useState(false);
  const pos = useSharedValue(0);
  const squash = useSharedValue(1);
  const start = met ? 1 : 0;
  const ink = useSharedValue(start);
  const pen = useSharedValue(start);

  useEffect(() => {
    if (!play) return;
    const settle = Easing.inOut(Easing.quad);
    pos.value = withSequence(
      withTiming(1.11, { duration: 300, easing: Easing.bezier(0.5, 0, 0.3, 1) }),
      withTiming(0.955, { duration: 125, easing: settle }),
      withTiming(1.02, { duration: 105, easing: settle }),
      withTiming(1, { duration: 90, easing: settle }),
    );
    squash.value = withSequence(
      withTiming(1.06, { duration: 300 }),
      withTiming(0.92, { duration: 125 }),
      withTiming(1.02, { duration: 105 }),
      withTiming(1, { duration: 90 }),
    );
    ink.value = withDelay(120, withTiming(1, { duration: 300 }));
    pen.value = withDelay(LAND_MS + 120, withTiming(1, { duration: 340, easing: Easing.bezier(0.5, 0, 0.2, 1) }));
    const timer = setTimeout(
      () => {
        setLanded(true);
        if (takeCelebrated()) tapHaptic();
        else successHaptic();
      },
      still ? 0 : LAND_MS,
    );
    return () => clearTimeout(timer);
  }, [play, still, pos, squash, ink, pen]);

  const { frame, playing } = show;
  const { number, check } = show.spots;
  const bounce = useAnimatedStyle(() => ({ transform: [{ translateY: frame.value.number }] }));
  const stamp = useAnimatedStyle(() => {
    const k = frame.value.check;
    return { transform: [{ translateY: k.y }, { scaleX: 1 + k.squash * 0.7 }, { scaleY: 1 - k.squash }] };
  });
  const beside = useAnimatedStyle(() => ({ transform: [{ translateY: frame.value.check.y }] }));
  const mark = useAnimatedStyle(() => ({ transform: [{ scaleX: pen.value }] }));
  const done = met || landed;
  const now = done ? streak : from;
  const word = [styles.word, { fontSize: 18 * scale, lineHeight: 32 * scale, color: c.text }];
  const sub = done ? t.home.studiedToday : now ? t.home.keepGoing : t.home.startStreak;

  return (
    <Card tone="fill" style={stacked ? { ...styles.card, ...styles.stacked } : styles.card}>
      <View
        style={[styles.row, hidden && styles.hidden]}
        accessible
        accessibilityLabel={`${t.home.streakDays(now)}. ${sub}`}
      >
        <View style={styles.marked}>
          <Animated.View
            style={[styles.pen, { top: LINE * 0.56 * scale, bottom: 3 * scale, backgroundColor: c.streakPen }, mark]}
          />
          <Animated.View ref={number} collapsable={false} style={bounce}>
            <RollNumber from={from} to={streak} size={SIZE * scale} line={LINE * scale} pos={pos} squash={squash} ink={ink} colors={[c.sub, c.text]} />
          </Animated.View>
          <Text allowFontScaling={false} style={word}>
            {t.home.streakUnit}
          </Text>
        </View>
        <Text allowFontScaling={false} style={word}>
          {t.home.streakWord}
        </Text>
      </View>
      <View style={[styles.sub, hidden && styles.hidden]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {done && (
          <View ref={check} collapsable={false}>
            <Animated.View style={stamp}>
              {landed ? (
                <Pop>
                  <Icon name="check" size={16} />
                </Pop>
              ) : (
                <Icon name="check" size={16} />
              )}
            </Animated.View>
            {playing === 'stamp' && <Spark frame={frame} color={c.text} />}
          </View>
        )}
        <Animated.View style={[styles.subText, beside]}>
          <T v="sub" style={done && { color: c.text, fontWeight: '700' }}>
            {done ? t.home.metToday : sub}
          </T>
        </Animated.View>
      </View>
    </Card>
  );
}

/** 체크를 밟을 때 퍼지는 선. [x, y, 각도], 체크 한가운데 기준 */
const RAYS = [[-17, -5, 20], [-14, 10, -45], [0, 15, 90], [14, 10, 45], [17, -5, -20]];
function Spark({ frame, color }: { frame: HomeShow['frame']; color: string }) {
  const burst = useAnimatedStyle(() => {
    const u = frame.value.check.spark;
    return { opacity: u > 0 ? 1 - u : 0, transform: [{ scale: 0.7 + 0.6 * u }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.spark, burst]}>
      {RAYS.map(([x, y, turn]) => (
        <View key={turn} style={[styles.ray, { backgroundColor: color, transform: [{ translateX: x }, { translateY: y }, { rotate: `${turn}deg` }] }]} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  spark: { position: 'absolute', left: 8, top: 8, width: 0, height: 0 },
  ray: { position: 'absolute', left: -3, top: -1, width: 6, height: 2, borderRadius: 1 },
  card: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, gap: 8 },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  hidden: { opacity: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
  marked: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  /** 진짜 형광펜처럼 각지게, 글자보다 조금 넘치게 */
  pen: { position: 'absolute', left: -3, right: -4, transformOrigin: 'left' },
  word: { fontWeight: '700', includeFontPadding: false },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 1 },
  subText: { flexShrink: 1 },
});
