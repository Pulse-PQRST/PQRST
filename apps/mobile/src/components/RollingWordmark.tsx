// 첫 화면 로고 — 따옴표는 그대로 있고 앞의 이름만 언어마다 위로 넘어간다
//   Pullin에서 2.2초, 나머지는 1.1초 멈춘다. '동작 줄이기'를 켜면 Pullin’에 멈춰 있다
import { useEffect, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useColors } from './ui';
import { LINE, Wordmark } from './Wordmark';

const WORDS = [
  { text: 'Pullin', hold: 2200 },
  { text: 'プルイン', hold: 1100 },
  { text: '普林', hold: 1100 },
  { text: 'Пуллин', hold: 1100 },
];
const COUNT = WORDS.length;
/** 튜토리얼 첫 인사도 같은 움직임을 쓴다 */
export const ROLL = { duration: 360, easing: Easing.bezier(0.3, 0, 0.1, 1) };
const SIZE = 56;

export function RollingWordmark() {
  const c = useColors();
  const size = SIZE * Math.min(useWindowDimensions().fontScale, 1.2);
  const still = useReducedMotion();
  const [widths, setWidths] = useState<number[]>([]);

  // 폭을 다 재기 전이나 '동작 줄이기'에서는 멈춘 이름을 보인다
  if (still) return <Wordmark size={size} color={c.text} />;
  return (
    <View>
      {WORDS.every((_, i) => widths[i] > 0) ? (
        <Rolling widths={widths} size={size} color={c.text} />
      ) : (
        <Wordmark size={size} color={c.text} />
      )}
      <View style={styles.measure} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {WORDS.map((w, i) => (
          <Text
            key={w.text}
            allowFontScaling={false}
            onLayout={(e) => {
              const { width } = e.nativeEvent.layout;
              setWidths((prev) => (prev[i] === width ? prev : Object.assign([...prev], { [i]: width })));
            }}
            style={[styles.word, { fontSize: size, lineHeight: size * LINE }]}
          >
            {w.text}
          </Text>
        ))}
      </View>
    </View>
  );
}

function Rolling({ widths, size, color }: { widths: number[]; size: number; color: string }) {
  /** 지금 몇 번째 글자인지. 계속 커지고, 넘어가는 동안에는 소수가 된다 */
  const pos = useSharedValue(0);

  useEffect(() => {
    let at = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      at += 1;
      pos.value = withTiming(at, ROLL);
      timer = setTimeout(next, ROLL.duration + WORDS[at % COUNT].hold);
    };
    timer = setTimeout(next, WORDS[0].hold);
    return () => clearTimeout(timer);
  }, [pos]);

  const clip = useAnimatedStyle(() => {
    const from = Math.floor(pos.value);
    const a = widths[from % COUNT];
    const b = widths[(from + 1) % COUNT];
    return { width: a + (b - a) * (pos.value - from) };
  });

  return (
    <Wordmark size={size} color={color}>
      <Animated.View style={[styles.clip, { height: size * LINE }, clip]}>
        <View style={styles.words}>
          {WORDS.map((w, i) => (
            <Word key={w.text} text={w.text} index={i} pos={pos} size={size} color={color} />
          ))}
        </View>
      </Animated.View>
    </Wordmark>
  );
}

function Word({ text, index, pos, size, color }: { text: string; index: number; pos: SharedValue<number>; size: number; color: string }) {
  const height = size * LINE;
  const roll = useAnimatedStyle(() => {
    // 0이면 제자리, 1이면 아래에서 기다림, 음수면 위로 나가는 중
    let d = (index - pos.value) % COUNT;
    if (d < 0) d += COUNT;
    if (d > COUNT - 1) d -= COUNT;
    return { opacity: Math.abs(d) < 1 ? 1 : 0, transform: [{ translateY: d * height }] };
  });
  return (
    <Animated.Text allowFontScaling={false} style={[styles.word, styles.stacked, { color, fontSize: size, lineHeight: height }, roll]}>
      {text}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  // 폭이 좁아지는 동안에도 글자가 줄바꿈되지 않게 넉넉히 둔다
  words: { position: 'absolute', left: 0, top: 0, width: 600 },
  stacked: { position: 'absolute', left: 0, top: 0 },
  word: { fontWeight: '700', includeFontPadding: false },
  measure: { position: 'absolute', left: 0, top: 0, width: 600, alignItems: 'flex-start', opacity: 0 },
});
