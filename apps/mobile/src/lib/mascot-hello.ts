// 튜토리얼 첫 인사에서 로고의 따옴표가 마스코트로 깨어나 뛰어내리는 움직임 (components/onboarding/GuideMascot.tsx)
//   시각(ms)을 넣으면 그때의 자리와 모양이 나온다. React Native를 import하지 않음 (mascot-hello.test.ts가 node로 바로 읽음)
import { tween } from './mascot-finish.ts';
import { clamp01, settle, smooth } from './mascot-jump.ts';

/** 로고에서 뛰어내리는 때. 글이 인사로 넘어가는 것도 이때다 */
export const LEAP_AT = 1450;
const LEAP_MS = 620;
const LEAP_HEIGHT = 58;
/** 사용법을 볼지 묻는 때. 글이 넘어가며 밀려 한 번 뛴다 */
export const ASK_AT = 3550;
const ASK_MS = 380;
const ASK_HEIGHT = 20;
export const HELLO_END = 5200;
const CROUCH_MS = 110;

export type HelloFrame = {
  /** 0이면 로고의 따옴표 자리, 1이면 글 위에 선 자리 */
  go: number;
  /** 뛰어오른 높이 */
  lift: number;
  /** 따옴표(180)에서 반 바퀴 더 돌아 바로 선다(360) */
  turn: number;
  /** 0이면 따옴표 크기, 1이면 다 큰 크기 */
  grow: number;
  /** 몸이 눌린 정도. 음수면 길쭉해진다 */
  squash: number;
  tilt: number;
  open: number;
  /** 로고일 때는 눈이 없다 */
  eyes: number;
  lookY: number;
};

const hop = (t: number, at: number, ms: number) => {
  'worklet';
  const u = (t - at) / ms;
  if (u < 0) return 0.16 * Math.sin(Math.PI * clamp01((t - at + CROUCH_MS) / CROUCH_MS));
  if (u < 1) return -0.1 * Math.abs(2 * u - 1) * clamp01(u * 6);
  return settle(t - at - ms);
};
const arc = (u: number, height: number) => {
  'worklet';
  return 4 * height * u * (1 - u);
};

export function helloFrame(t: number): HelloFrame {
  'worklet';
  const go = clamp01((t - LEAP_AT) / LEAP_MS);
  const grow = smooth(go);
  return {
    go,
    lift: arc(go, LEAP_HEIGHT) + arc(clamp01((t - ASK_AT) / ASK_MS), ASK_HEIGHT),
    turn: 180 + 180 * grow,
    grow,
    squash: t < ASK_AT - CROUCH_MS ? hop(t, LEAP_AT, LEAP_MS) : hop(t, ASK_AT, ASK_MS),
    // 깨어나 꿈틀 → 꾸벅 → 갸웃
    tilt: tween(t, [
      [1000, 0], [1080, -9], [1170, 9], [1260, -6], [1340, 0],
      [2300, 0], [2520, 21], [2800, 21], [3060, 0],
      [3970, 0], [4190, -12], [4900, -12], [5150, 0],
    ]),
    open: tween(t, [[760, 0.1], [900, 1], [1120, 1], [1190, 0.1], [1290, 1], [2320, 1], [2460, 0.1], [2840, 0.1], [2980, 1]]),
    eyes: tween(t, [[700, 0], [760, 1]]),
    lookY: tween(t, [[ASK_AT, 0], [ASK_AT + 250, 44]]),
  };
}
