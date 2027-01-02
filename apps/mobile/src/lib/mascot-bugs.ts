// 신고 안내 화면에서 마스코트들이 벌레를 쫓는 움직임 (components/onboarding/BugHunt.tsx)
//   벌레가 작은 폰에서 튀어나와 달아나고, 뛰어넘어 되돌아가다 잠자리채에 잡히고, 빠져나와 다시 폰으로 숨는다
//   시각(초)을 넣으면 그때의 자리와 모양이 나온다. 자리는 폭 342, 바닥 0(위가 음수)인 그림 칸 기준
//   React Native를 import하지 않음 (mascot-bugs.test.ts가 node로 바로 읽음)
import { clamp01, smooth } from './mascot-jump.ts';

/** 한 바퀴. 끝과 처음이 이어진다 */
export const HUNT_S = 10.5;
export const HUNT_W = 342;
/** '동작 줄이기'를 켰을 때의 모습: 벌레를 막 잡았다 */
export const HUNT_STILL = 5.95;

const OUT = 0.6;
const CAUGHT = 5.42;
const BURST = 8.35;
const HIDDEN = 9.1;

export type Runner = { x: number; y: number; tilt: number; squash: number; lookX: number; lookY: number; open: number };
export type Prop = { x: number; y: number; turn: number; scale: number; flip: number; opacity: number };
export type HuntFrame = {
  net: Runner;
  hammer: Runner;
  chaser: Runner;
  chief: Runner;
  bug: Prop;
  /** 달릴 때 다리와 더듬이가 까딱이는 각도 */
  legs: number;
  feelers: number;
  puff: Prop;
  phone: Prop;
  /** 벌레가 드나드는 화면 속 구멍 (0~1) */
  hole: number;
  netTool: Prop;
  hammerTool: Prop;
  flag: Prop;
  spark: Prop;
};

type Keys = [number, number][];
/** [뛰는 때, 떠 있는 시간, 높이] */
type Hops = [number, number, number][];

const tween = (t: number, list: Keys) => {
  'worklet';
  if (t <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) {
    const [at, v] = list[i];
    if (t < at) {
      const [from, before] = list[i - 1];
      return before + (v - before) * smooth((t - from) / (at - from));
    }
  }
  return list[list.length - 1][1];
};
const shake = (s: number, size: number) => {
  'worklet';
  return s < 0 ? 0 : size * Math.exp(-7 * s) * Math.sin(6 * Math.PI * s);
};
const arc = (u: number, height: number) => {
  'worklet';
  return 4 * height * u * (1 - u);
};
const jump = (t: number, list: Hops) => {
  'worklet';
  let y = 0;
  let squash = 0;
  for (const [at, s, height] of list) {
    const u = (t - at) / s;
    if (u < 0) squash += u > -0.3 ? 0.14 * Math.sin((Math.PI * (u + 0.3)) / 0.3) : 0;
    else if (u < 1) {
      y += arc(u, height);
      squash -= 0.1 * Math.abs(2 * u - 1) * smooth(Math.min(u, 1 - u) / 0.15);
    } else squash += 0.26 * Math.exp(-9 * (t - at - s)) * Math.sin(6 * Math.PI * (t - at - s));
  }
  return { y, squash };
};
/** at들에 한 번씩 깜빡인다 */
const blinkAt = (t: number, list: number[]) => {
  'worklet';
  for (const at of list) {
    const s = t - at;
    if (s >= 0 && s < 0.19) return s < 0.08 ? 1 - (0.9 * s) / 0.08 : 0.1 + (0.9 * (s - 0.08)) / 0.11;
  }
  return 1;
};

const CHEER: Hops = [[6, 0.38, 12], [6.45, 0.38, 12]];
const SCARE: Hops = [[BURST, 0.34, 11]];
const NET: Keys = [[0, 84], [1.05, 84], [2.6, 178], [3.35, 182], [4.6, 158], [4.9, 158], [5.45, 137], [8.8, 137], [10.1, 84]];
const HAMMER: Keys = [[0, 112], [1, 112], [2.55, 203], [3.35, 207], [4.8, 186], [8.9, 186], [10.2, 112]];
const CHASER: Keys = [[0, 140], [0.95, 140], [2.5, 228], [3.35, 231], [4.9, 214], [9, 214], [10.3, 140]];
const CHIEF_X = 294;
const CRATE = 24;

/** 신고 손잡이를 누른 뒤의 반응. s: 누른 뒤 흐른 시간(초), i: 몇 번째 마스코트. 폴짝 뛰며 손잡이 쪽을 본다 */
export const GLANCE_S = 2.2;
export function glance(s: number, i: number) {
  'worklet';
  const r = s - i * 0.05;
  const look = r > 0 && r < 2 ? smooth(r / 0.08) * (1 - smooth((r - 1.85) / 0.15)) : 0;
  return look ? { look, ...jump(r, [[0.3, 0.42, 11]]) } : { look: 0, y: 0, squash: 0 };
}

export function huntFrame(t: number): HuntFrame {
  'worklet';
  const { sin, abs, min, max, PI } = Math;
  const out = clamp01((t - OUT) / 0.6);
  const over = clamp01((t - 2.75) / 0.75);
  const back = clamp01((t - 8.4) / 0.7);
  const inside = t < OUT || t > HIDDEN;
  const struggle = t > 7 && t < BURST ? ((t - 7) / (BURST - 7)) * (1 - smooth((t - 8.25) / 0.1)) : 0;
  const running = (t > 1.25 && t < 2.3) || (t > 3.5 && t < 4.2);
  const flying = (out > 0 && out < 1) || (over > 0 && over < 1) || (back > 0 && back < 1);

  let x: number;
  let y = 0;
  if (t < OUT + 0.6) {
    x = 31 + 141 * out;
    y = 30 * (1 - out) + arc(out, 26);
  } else if (t < 2.75) x = tween(t, [[1.25, 172], [2.3, 250]]);
  else if (t < 3.5) {
    x = 250 - 106 * over;
    y = arc(over, 60);
  } else if (t < 8.4) x = tween(t, [[3.5, 144], [4.3, 96]]);
  else {
    x = 96 - 65 * back;
    y = 30 * back + arc(back, 32);
  }
  const flip = t < 2.5 ? 1 : -1;
  const rattle = struggle * abs(sin(t * 15)) * 6;

  const person = (path: Keys, hops: Hops, blinks: number[], i: number): Runner => {
    const px = tween(t, path);
    const speed = tween(t + 0.03, path) - tween(t - 0.03, path);
    const h = jump(t, hops);
    const step = abs(sin(t * 12 + i * 2)) * 4 * clamp01(abs(speed) / 0.6);
    return {
      x: px,
      y: -h.y - step,
      tilt: clamp01(abs(speed) / 5) * (speed < 0 ? -11 : 11),
      // 숨 쉬기. 한 바퀴의 끝과 처음이 이어지게 다섯 번
      squash: h.squash - 0.014 * sin((10 * PI * t) / HUNT_S + i),
      // 눈이 몸 오른쪽에 치우쳐 있어 왼쪽을 볼 때는 더 옮긴다
      lookX: inside || x < px ? -110 : 50,
      lookY: inside ? 0 : y > 20 ? -40 : 10,
      open: blinkAt(t, blinks),
    };
  };
  const net = person(NET, [[0.84, 0.34, 12], [4.9, 0.55, 24], [BURST, 0.34, 12]], [0.2, 3.9, 6.6, 9.9], 0);
  const hammer = person(HAMMER, [[0.78, 0.34, 12], ...CHEER, ...SCARE], [1.9, 4.5, 7.4, 9.4], 1);
  const chaser = person(CHASER, [[0.72, 0.34, 12], ...CHEER, ...SCARE], [0.3, 3.1, 5.6, 7.7, 10], 2);
  // 감독은 벌레가 나오면 펄쩍 뛰고, 나와 있는 동안에만 깃발을 흔든다 (잡혀 있을 때는 천천히)
  const chief = person([[0, CHIEF_X]], [[0.68, 0.46, 22], [2.2, 0.34, 10], ...CHEER, ...SCARE], [1.5, 4.2, 5.2, 7.1, 9.6], 3);
  chief.y -= CRATE;
  const wave = 10 * min(t, 5.4) + 2.5 * (min(max(t, 5.4), BURST) - 5.4) + 10 * max(0, t - BURST);
  const waving = smooth((t - 0.7) / 0.2) * (1 - smooth((t - 9.05) / 0.25));

  const slam = smooth((t - 5.2) / 0.22) * (1 - smooth((t - BURST) / 0.2));
  const held = smooth((slam - 0.9) / 0.1);
  const flash = (t - CAUGHT) / 0.28;
  const wobble = (t > 0.1 && t < OUT ? 7 * sin(t * 38) * smooth((t - 0.1) / 0.3) * smooth((OUT - t) / 0.08) : 0) + shake(t - OUT, 7) + shake(t - HIDDEN, 9);

  return {
    net,
    hammer,
    chaser,
    chief,
    bug: {
      x,
      y: -y - rattle - (running ? abs(sin(t * 26)) * 2 : 0),
      turn: flying ? -16 : running ? 4 * sin(t * 26) : struggle ? 8 * sin(t * 21) : 0,
      scale: min(0.45 + 0.55 * clamp01(out * 2.5), 1 - 0.5 * clamp01(back * 2 - 1)),
      flip,
      opacity: inside ? 0 : 1,
    },
    legs: running ? 16 * sin(t * 34) : struggle ? 12 * sin(t * 30) : 0,
    feelers: 6 * sin(t * 7),
    puff: { x, y: 0, turn: 0, scale: 0.8 + 0.3 * abs(sin(t * 18)), flip, opacity: running ? 0.9 : 0 },
    phone: { x: 31, y: 0, turn: -4 + wobble, scale: 1, flip: 1, opacity: 1 },
    hole:
      t < 8.4
        ? smooth((t - 0.45) / 0.15) * (1 - smooth((t - 1.2) / 0.35))
        : smooth((t - 8.4) / 0.2) * (1 - smooth((t - 9.15) / 0.3)),
    netTool: {
      x: net.x - 5,
      y: net.y - 12 - held * rattle * 0.7,
      turn: 100 * (1 - slam) + held * struggle * 9 * sin(t * 23),
      scale: 1,
      flip: 1,
      opacity: 1,
    },
    hammerTool: { x: hammer.x + 12, y: hammer.y - 10, turn: -10 + 9 * sin((28 * PI * t) / HUNT_S), scale: 0.75, flip: 1, opacity: 1 },
    flag: { x: CHIEF_X - 16, y: chief.y - 11, turn: 14 + 22 * sin(wave) * waving, scale: 1, flip: -1, opacity: 1 },
    spark: { x: 96, y: -40, turn: 0, scale: 0.5 + 0.8 * clamp01(flash), flip: 1, opacity: flash > 0 && flash < 1 ? 1 - flash : 0 },
  };
}
