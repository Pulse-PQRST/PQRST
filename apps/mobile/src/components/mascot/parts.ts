// 마스코트(따옴표)의 모양 — 동그란 몸 + 꼬리 + 눈 두 개. 움직임은 Mascot.tsx(앱)와 Gulp.tsx(공유 화면)에 있다
//   iOS 공유 확장(targets/share)도 쓴다. 그래서 react-native 말고는 아무것도 가져오지 않는다
//   몸은 View, 꼬리만 그림이다. 공중제비에서 꼬리가 몸속으로 말려 들어가야 해서 나눴다 (StreakRoll.tsx)
import type { ColorValue, ImageStyle, ViewStyle } from 'react-native';

/** 꼬리. 색은 tintColor로 입힌다. 확장 번들에 그림 파일을 따로 싣지 않으려고 코드에 넣었다 (Wordmark.tsx와 같다) */
export const TAIL =
  'data:image/png;base64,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';

/** 그림을 그린 칸. 아래 숫자는 모두 이 칸 기준이고, 실제 크기는 폭에 맞춰 줄인다 */
const W = 464;
const H = 768;
/** 몸의 한가운데와 반지름 */
const CX = 232;
const CY = 536;
const R = 230;
const EYE_R = 44;
const EYES = [190, 340];
const EYE_Y = 541;

export const mascotHeight = (width: number) => (width * H) / W;
/** 몸 한가운데에서 바닥까지 */
export const ballRise = (width: number) => (width * (H - CY)) / W;
export const ballSize = (width: number) => (width * R * 2) / W;
/** 눈이 움직이는 거리. 그림 칸 기준 숫자를 화면 크기로 */
export const eyeShift = (width: number, v: number) => {
  'worklet';
  return (width * v) / W;
};

export function partStyles(width: number, color: ColorValue, eyeColor: ColorValue) {
  const u = width / W;
  const box: ViewStyle = { width, height: H * u };
  const ball: ViewStyle = {
    position: 'absolute',
    left: (CX - R) * u,
    top: (CY - R) * u,
    width: R * 2 * u,
    height: R * 2 * u,
    borderRadius: R * u,
    backgroundColor: color,
  };
  const tail: ImageStyle = { position: 'absolute', left: 0, top: 0, width: 372 * u, height: 540 * u, tintColor: color, transformOrigin: [CX * u, CY * u, 0] };
  const eyes: ViewStyle = { position: 'absolute', left: 0, top: (EYE_Y - EYE_R) * u, width, height: EYE_R * 2 * u };
  const eye = (i: 0 | 1): ViewStyle => ({
    position: 'absolute',
    left: (EYES[i] - EYE_R) * u,
    width: EYE_R * 2 * u,
    height: EYE_R * 2 * u,
    borderRadius: EYE_R * u,
    backgroundColor: eyeColor,
  });
  return { box, ball, tail, eyes, eyeLeft: eye(0), eyeRight: eye(1) };
}
