// 공유를 마쳤을 때 — 종이쪽지를 쏙 받아먹는 마스코트. Android 공유 화면(app/share.tsx)과 iOS 공유 확장(targets/share)이 같이 쓴다
//   확장에서는 Reanimated를 쓸 수 없어서 react-native의 Animated로 움직인다
//   두 화면 모두 0.9초 뒤에 스스로 닫히므로 그 안에 끝난다
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, type ColorValue, Easing, View } from 'react-native';

import { partStyles, TAIL } from './parts';

const WIDTH = 28;
const TOTAL = 650;

export function Gulp({ color, eyeColor, slipColor }: { color: ColorValue; eyeColor: ColorValue; slipColor: ColorValue }) {
  const [time] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let gone = false;
    // '동작 줄이기'면 가만히 있는 모습만. 알 수 없을 때도 움직이지 않는다
    AccessibilityInfo.isReduceMotionEnabled()
      .then((still) => {
        if (!still && !gone) Animated.timing(time, { toValue: TOTAL, duration: TOTAL, easing: Easing.linear, useNativeDriver: true }).start();
      })
      .catch(() => {});
    return () => {
      gone = true;
      time.stopAnimation();
    };
  }, [time]);
  const at = (inputRange: number[], outputRange: number[]) => time.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  const parts = partStyles(WIDTH, color, eyeColor);
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View
        style={[
          parts.box,
          { transformOrigin: 'bottom' },
          { transform: [{ scaleX: at([0, 280, 380, 500, 610], [1, 0.95, 1.2, 0.95, 1]) }, { scaleY: at([0, 280, 380, 500, 610], [1, 1.07, 0.8, 1.06, 1]) }] },
        ]}
      >
        <Animated.Image source={{ uri: TAIL }} fadeDuration={0} style={parts.tail} />
        <View style={parts.ball} />
        <Animated.View style={[parts.eyes, { transform: [{ scaleY: at([340, 390, 470, 560], [1, 0.15, 0.15, 1]) }] }]}>
          <View style={parts.eyeLeft} />
          <View style={parts.eyeRight} />
        </Animated.View>
      </Animated.View>
      <Animated.View
        style={{
          position: 'absolute',
          left: WIDTH / 2 - 26,
          bottom: 6,
          width: 52,
          height: 18,
          backgroundColor: slipColor,
          opacity: at([0, 30, 340, 370], [0, 1, 1, 0]),
          transform: [
            { translateX: at([0, 100, 200, 300, 370], [70, 64, 46, 18, 0]) },
            { translateY: at([0, 100, 200, 300, 370], [-46, -42, -30, -12, 0]) },
            { rotate: time.interpolate({ inputRange: [0, 370], outputRange: ['10deg', '0deg'], extrapolate: 'clamp' }) },
            { scale: at([0, 100, 200, 300, 370], [1, 0.93, 0.72, 0.38, 0.15]) },
          ],
        }}
      />
    </View>
  );
}
