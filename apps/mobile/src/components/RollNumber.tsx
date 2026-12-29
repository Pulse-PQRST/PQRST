// 넘어가는 숫자 — from이 위로 나가고 to가 아래에서 올라온다. 연속 일수(홈 카드, 결과 화면)에 쓴다
import { StyleSheet, View } from 'react-native';
import Animated, { interpolateColor, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

/** 두 숫자 사이 간격. 튕길 때 다음 숫자가 비치지 않게 */
const GAP = 0.3;

export function RollNumber({
  from,
  to,
  size,
  line,
  pos,
  squash,
  ink,
  colors,
}: {
  from: number;
  to: number;
  size: number;
  /** 줄 높이 */
  line: number;
  /** 0이면 from, 1이면 to. 1을 넘으면 튕긴다 */
  pos: SharedValue<number>;
  /** 튕길 때 위아래로 늘어나는 정도 (기본 1) */
  squash?: SharedValue<number>;
  /** 글자색: 0이면 colors[0], 1이면 colors[1] */
  ink: SharedValue<number>;
  colors: [string, string];
}) {
  const step = line + size * GAP;
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: -pos.value * step }] }));
  const text = useAnimatedStyle(() => ({
    color: interpolateColor(ink.value, [0, 1], colors),
    transform: [{ scaleY: squash ? squash.value : 1 }],
  }));
  const digits = [styles.digits, { fontSize: size, lineHeight: line, height: line }, text];
  return (
    <View style={{ height: line, overflow: 'hidden' }}>
      <Animated.View style={[{ gap: size * GAP }, move]}>
        <Animated.Text allowFontScaling={false} style={digits}>
          {from}
        </Animated.Text>
        <Animated.Text allowFontScaling={false} style={digits}>
          {to}
        </Animated.Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  digits: { fontWeight: '800', fontVariant: ['tabular-nums'], includeFontPadding: false, textAlign: 'right', transformOrigin: 'bottom' },
});
