// 홈에서 마스코트가 로고의 따옴표(’) 자리로 들어가고 나오는 움직임 (components/home/HomeShow.tsx)
//   시각(초)과 화면에서 잰 자리를 넣으면 그때의 모습이 나온다. 자리는 로고 왼쪽 위가 (0, 0)
//   마스코트는 눈이 달린 ‘ 모양이고, 180도 돌면 ’가 된다
//   React Native를 import하지 않음 (mascot-home.test.ts가 node로 바로 읽음)
import { tween } from './mascot-finish.ts';
import { clamp01, smooth } from './mascot-jump.ts';

/** step: 글자 밟고 오기 / rise: n 뒤에서 쑥 / roll: 카드 위로 굴러오기 */
export const GREETINGS = ['step', 'rise', 'roll'] as const;
/** number: 연속 숫자 구경 / stamp: '오늘 달성!' 체크 밟기 / ball: i의 점으로 공놀이 */
export const VISITS = ['number', 'stamp', 'ball'] as const;
/** press: 로고를 누르고 있는 동안 / pop: 손을 떼면 튕겨 나온다 */
export type Act = (typeof GREETINGS)[number] | (typeof VISITS)[number] | 'press' | 'pop';

/** 바로 전에 나온 것은 빼고 고른다. random은 0 이상 1 미만 */
export function pickAct<A extends Act>(list: readonly A[], last: Act | null, random: number): A {
  const rest = list.filter((a) => a !== last);
  return rest[Math.floor(random * rest.length)];
}

/** 서 있는 마스코트의 폭과 높이 */
export const HOME_MASCOT = 15;
const HALF = (HOME_MASCOT * 768) / 464 / 2;
/** 글자 위에서는 작아진다. 원래 크기로는 상태 표시줄에 닿는다 */
const SMALL = 0.7;

export type Stage = {
  /** 화면 왼쪽 끝 */
  left: number;
  /** Pullin 여섯 글자의 가운데 */
  letters: number[];
  /** P, l, n의 윗선 */
  capTop: number;
  stemTop: number;
  lowTop: number;
  /** 따옴표의 가운데와, 서 있는 마스코트에 견준 크기 */
  mark: { x: number; y: number; scale: number };
  /** i의 점 */
  dot: { x: number; y: number };
  /** 연속학습 카드의 윗선과 오른쪽 끝, 그 위에서 마스코트가 서는 자리 */
  card: { y: number; right: number; home: number };
  number: number;
  check: { x: number; y: number };
};

export type HomeFrame = {
  x: number;
  y: number;
  turn: number;
  scale: number;
  tilt: number;
  squash: number;
  lookX: number;
  lookY: number;
  open: number;
  /** 로고에서는 눈이 없다 */
  eyes: number;
  /** 비어 있는 따옴표 자리의 흐린 표시 */
  ghost: number;
  /** 이 선 아래는 가린다 (글자 뒤에서 나올 때). 없으면 null */
  clip: number | null;
  letters: number[];
  number: number;
  check: { y: number; squash: number; spark: number };
  dot: { x: number; y: number; scale: number };
};

export const REST: HomeFrame = {
  x: 0,
  y: 0,
  turn: 180,
  scale: 0,
  tilt: 0,
  squash: 0,
  lookX: 0,
  lookY: 0,
  open: 1,
  eyes: 0,
  ghost: 0,
  clip: null,
  letters: [0, 0, 0, 0, 0, 0],
  number: 0,
  check: { y: 0, squash: 0, spark: 0 },
  dot: { x: 0, y: 0, scale: 1 },
};

/** 움직임이 걸리는 시간. press는 손을 뗄 때까지 */
export const ACT_S: Record<Act, number> = { step: 3.2, rise: 2.8, roll: 3.55, number: 5.1, stamp: 5.3, ball: 5.2, press: 60, pop: 3.4 };
/** 이만큼은 눌려 있어야 튕긴다. 톡 누르고 떼도 눌리는 것이 보이게 */
export const PRESS_MS = 320;

const spring = (s: number, size: number) => {
  'worklet';
  return s < 0 ? 0 : size * Math.exp(-8 * s) * Math.sin(6 * Math.PI * s);
};
const settle = (s: number) => {
  'worklet';
  return s < 0 ? 0 : 0.26 * Math.exp(-9 * s) * Math.sin(6 * Math.PI * s);
};
const blinkAt = (t: number, list: number[]) => {
  'worklet';
  for (const at of list) {
    const s = t - at;
    if (s >= 0 && s < 0.19) return s < 0.08 ? 1 - (0.9 * s) / 0.08 : 0.1 + (0.9 * (s - 0.08)) / 0.11;
  }
  return 1;
};

type Spot = [x: number, y: number, turn: number, scale: number];
/** puff: 떠 있는 동안 커지는 정도 */
type Hop = { at: number; s: number; to: Spot; height: number; puff?: number };
type Script = { start: Spot; hops: Hop[]; look: [at: number, x: number, y: number][]; blinks: number[] };

/** 마스코트가 어디로 언제 뛰고 어디를 보는지 */
function script(act: Act, s: Stage): Script {
  'worklet';
  // 발이 카드 윗선에 1 묻힌다 (SleepingMascot과 같다)
  const floor = s.card.y + 1 - HALF;
  const card = (turn: number, x = s.card.home): Spot => [x, floor, turn, 1];
  const mark = (turn: number): Spot => [s.mark.x, s.mark.y, turn, s.mark.scale];
  const on = (i: number, top: number): Spot => [s.letters[i], top - HALF * SMALL - 1, 0, SMALL];
  const number = s.number - 1;
  const middle = (s.card.home + s.check.x) / 2;
  switch (act) {
    case 'step':
      return {
        start: [s.left - 12, s.capTop - 8, 0, SMALL],
        hops: [
          { at: 0.2, s: 0.36, to: on(0, s.capTop), height: 9 },
          { at: 0.62, s: 0.34, to: on(2, s.stemTop), height: 10 },
          { at: 1.02, s: 0.34, to: on(5, s.lowTop), height: 10 },
          { at: 2.4, s: 0.46, to: mark(180), height: 12 },
        ],
        look: [[0, 70, 0], [1.3, 70, 0], [1.4, 0, 0], [2.2, 0, 0], [2.3, 80, 0]],
        blinks: [2.22],
      };
    case 'rise':
      return {
        start: [s.letters[5], s.lowTop + HALF * SMALL, 0, SMALL],
        hops: [{ at: 1.95, s: 0.46, to: mark(180), height: 11 }],
        look: [[0.42, 0, 0], [0.54, -110, 0], [0.92, -110, 0], [1.04, 70, 0], [1.42, 70, 0], [1.54, 0, 0], [1.68, 0, 0], [1.78, 80, 0]],
        blinks: [0.94, 1.56],
      };
    case 'roll':
      return {
        start: [s.card.right + 35, floor - 14, 0, 1],
        hops: [
          { at: 0.1, s: 0.32, to: card(0, s.card.right - 22), height: 4 },
          { at: 2.75, s: 0.46, to: mark(180), height: 14 },
        ],
        look: [[2.5, 0, 0], [2.6, 0, -90]],
        blinks: [2.4],
      };
    case 'number':
      return {
        start: mark(180),
        hops: [
          { at: 0.15, s: 0.46, to: card(360), height: 14 },
          { at: 1, s: 0.34, to: card(360, number), height: 9 },
          { at: 2.05, s: 0.34, to: card(360, number), height: 11 },
          { at: 2.45, s: 0.34, to: card(360, number), height: 11 },
          { at: 3.4, s: 0.34, to: card(360), height: 9 },
          { at: 4.25, s: 0.46, to: mark(540), height: 14 },
        ],
        look: [[0.65, 0, 0], [0.8, -110, 0], [1.35, 0, 100], [3.15, 0, 100], [3.25, 70, 0], [3.75, 70, 0], [3.9, 0, -90]],
        blinks: [1.7, 3],
      };
    case 'stamp':
      return {
        start: mark(180),
        hops: [
          { at: 0.15, s: 0.46, to: card(360), height: 14 },
          { at: 0.75, s: 0.38, to: card(360, middle), height: 14 },
          { at: 1.19, s: 0.38, to: card(360, s.check.x), height: 14 },
          { at: 1.93, s: 0.5, to: [s.check.x, s.check.y - 7 - HALF, 360, 1], height: 30 },
          { at: 2.45, s: 0.44, to: card(360, s.check.x), height: 10 },
          { at: 3.45, s: 0.38, to: card(360, middle), height: 14 },
          { at: 3.89, s: 0.38, to: card(360), height: 14 },
          { at: 4.45, s: 0.46, to: mark(540), height: 14 },
        ],
        look: [[0.55, 0, 0], [0.67, 70, 0], [1.55, 70, 0], [1.67, 0, 100], [2.85, 0, 100], [2.97, 0, 0], [3.25, 0, 0], [3.35, -110, 0], [4.25, -110, 0], [4.35, 0, -90]],
        blinks: [3.1],
      };
    case 'ball': {
      const side = card(360, s.card.home + 33);
      return {
        start: mark(180),
        hops: [
          { at: 0.15, s: 0.52, to: side, height: 16 },
          { at: 1.45, s: 0.22, to: side, height: 4 },
          { at: 2, s: 0.22, to: side, height: 5 },
          { at: 2.53, s: 0.3, to: side, height: 10 },
          { at: 3.7, s: 0.4, to: card(360), height: 12 },
          { at: 4.35, s: 0.46, to: mark(540), height: 14 },
        ],
        look: [[0.65, 0, 0], [0.77, -110, -90], [1.35, -60, -90], [1.55, 0, -100], [2.75, 0, -100], [2.9, -110, -90], [3.35, -110, -90], [3.45, 0, 0], [4.15, 0, 0], [4.25, 0, -90]],
        blinks: [3.4],
      };
    }
    case 'press':
      return { start: mark(180), hops: [], look: [[0, 0, 0]], blinks: [] };
    case 'pop':
      return {
        start: mark(180),
        hops: [
          { at: 0.04, s: 0.58, to: card(720), height: 30, puff: 0.3 },
          { at: 0.66, s: 0.22, to: card(720), height: 5 },
          { at: 2.54, s: 0.46, to: mark(900), height: 14 },
        ],
        look: [[2.1, 0, 0], [2.2, 0, -90]],
        blinks: [1.89],
      };
  }
}

const BOW_AT = 1.52;
const ROLL = { at: 0.42, s: 1.35 };
/** 어질어질한 동안 */
const DIZZY: Partial<Record<Act, [number, number]>> = { roll: [1.77, 2.42], pop: [0.94, 1.84] };
const STAMP_AT = 2.43;

export function homeFrame(act: Act, t: number, s: Stage): HomeFrame {
  'worklet';
  const { sin, cos, abs, min, max, PI, exp } = Math;
  const { start, hops, look, blinks } = script(act, s);
  let [x, y, turn, scale] = start;
  const breath = -0.014 * sin(t * 3) * (act === 'press' ? 0 : 1);
  let squash = breath;
  let landed = act === 'pop' ? 0 : -1;
  for (const h of hops) {
    const u = (t - h.at) / h.s;
    if (u < 0) {
      // 뛰기 전에 웅크린다. 막 내려앉았으면 그 틈만큼만
      const gap = min(0.13, h.at - landed);
      const ready = gap > 0.05 ? (t - h.at + gap) / gap : 0;
      if (ready > 0) squash += 1.15 * gap * sin(PI * ready);
      break;
    }
    const [tx, ty, tturn, tscale] = h.to;
    if (u < 1) {
      const e = smooth(u);
      x += (tx - x) * u;
      y += (ty - y) * u - 4 * h.height * u * (1 - u);
      turn += (tturn - turn) * e;
      scale += (tscale - scale) * e + (h.puff ?? 0) * sin(PI * u);
      // 덜 펴진 채로 뛰면 남은 눌림을 뜨면서 편다
      const left = breath + (landed > 0 ? settle(h.at - landed) : 0);
      squash = left * (1 - smooth(u / 0.2)) - 0.1 * abs(2 * u - 1) * smooth(min(u, 1 - u) / 0.15);
      break;
    }
    x = tx;
    y = ty;
    turn = tturn;
    scale = tscale;
    landed = h.at + h.s;
    squash = breath + settle(t - landed);
  }

  let tilt = 0;
  let lookX = tween(t, look.map(([at, v]): [number, number] => [at, v]));
  let lookY = tween(t, look.map(([at, , v]): [number, number] => [at, v]));
  let open = blinkAt(t, blinks);
  const letters = [0, 0, 0, 0, 0, 0];
  let number = 0;
  let clip: number | null = null;
  let check = REST.check;
  let dot = { ...s.dot, scale: 1 };

  if (act === 'step') {
    const bow = tween(t, [[BOW_AT, 0], [BOW_AT + 0.2, 1], [BOW_AT + 0.5, 1], [BOW_AT + 0.75, 0]]);
    tilt += 20 * bow;
    squash += 0.1 * bow;
    lookY += 50 * bow;
    letters[0] = spring(t - 0.56, 6);
    letters[2] = spring(t - 0.96, 6);
    letters[5] = spring(t - 1.36, 6) + spring(t - 2.4, 3);
  } else if (act === 'rise') {
    y += tween(t, [[0.1, 0], [0.34, -2 * HALF * SMALL - 1], [1.95, -2 * HALF * SMALL - 1], [2.41, 0]]);
    if (t < 2) clip = s.lowTop - 1;
  } else if (act === 'roll' && t >= ROLL.at && t < hops[1].at) {
    const u = clamp01((t - ROLL.at) / ROLL.s);
    const e = 1 - (1 - u) * (1 - u);
    x += (s.card.home - x) * e;
    if (u < 1) {
      // 구르는 동안에는 가장 아래쪽이 카드에 닿아 있다
      const r = -4 * PI * e;
      turn = -720 * e;
      y = s.card.y + 1 - (abs(cos(r)) * HALF + (abs(sin(r)) * HOME_MASCOT) / 2);
      squash = 0;
    }
  } else if (act === 'roll' && t >= hops[1].at) {
    // 굴러온 자리에서 뛴다
    x += (s.card.home - (s.card.right - 22)) * (1 - clamp01((t - hops[1].at) / hops[1].s));
  } else if (act === 'number') {
    number = spring(t - 2.39, 7) + spring(t - 2.79, 7);
  } else if (act === 'stamp') {
    const u = t - STAMP_AT;
    if (u >= 0) check = { y: spring(u, 5), squash: 0.55 * exp(-6 * u) * cos(5 * PI * u) * smooth(u / 0.03), spark: u < 0.4 ? u / 0.4 : 0 };
  } else if (act === 'ball') {
    const hit = { x: s.card.home + 36.5, y: s.card.y + 1 - 2 * HALF - 4 };
    const fly = (at: number, from: { x: number; y: number }, to: { x: number; y: number }, height: number) => {
      const u = (t - at) / 0.55;
      return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u - 4 * height * u * (1 - u) };
    };
    let p = { x: s.dot.x, y: s.dot.y };
    if (t > 0.75 && t < 1) p.x += 1.1 * sin((t - 0.75) * 50) * smooth((t - 0.75) / 0.1) * smooth((1 - t) / 0.05);
    else if (t >= 1 && t < 1.55) p = fly(1, s.dot, hit, 12);
    else if (t >= 1.55 && t < 2.1) p = fly(1.55, hit, hit, 26);
    else if (t >= 2.1 && t < 2.65) p = fly(2.1, hit, hit, 30);
    else if (t >= 2.65 && t < 3.2) p = fly(2.65, hit, s.dot, 24);
    letters[4] = spring(t - 3.2, 6);
    dot = { x: p.x, y: p.y + letters[4], scale: 1 + 0.75 * smooth((t - 1) / 0.2) * (1 - smooth((t - 2.95) / 0.25)) };
  } else if (act === 'press' || act === 'pop') {
    // 꾹 눌려 떨다가, 놓이면 길게 늘어나며 튕긴다
    const pressed = act === 'press' ? smooth(t / 0.28) : 1 - smooth(t / 0.09);
    const shake = act === 'press' ? 0.03 * smooth((t - 0.2) / 0.3) * sin(t * 75) : 0;
    squash = min(0.45, squash + 0.4 * pressed) + shake - (act === 'pop' ? 0.2 * tween(t, [[0.02, 0], [0.1, 1], [0.34, 0]]) : 0);
    // 거꾸로 서 있으니 발이 위다. 글줄 쪽으로 눌리게 내린다
    y += 2 * HALF * s.mark.scale * 0.9 * max(0, squash) * pressed;
    if (act === 'pop') for (let i = 0; i < 6; i++) letters[i] = spring(t - 0.04 - (5 - i) * 0.045, (i + 2) * 0.9);
  }

  if (act === 'roll') open = min(open, tween(t, [[ROLL.at, 1], [ROLL.at + 0.08, 0.12], [1.74, 0.12], [1.9, 1]]));

  const dizzy = DIZZY[act];
  if (dizzy && t > dizzy[0] && t < dizzy[1]) {
    const u = (t - dizzy[0]) / (dizzy[1] - dizzy[0]);
    tilt += 13 * sin(u * PI * 4) * (1 - u);
    lookX = 70 * sin(u * PI * 6) * (1 - u);
    open = min(open, tween(t, [[dizzy[0], 1], [dizzy[0] + 0.08, 0.55], [dizzy[1] - 0.08, 0.55], [dizzy[1], 1]]));
  }

  return {
    x,
    y,
    turn,
    scale,
    tilt,
    squash,
    lookX,
    lookY,
    open,
    eyes: smooth((scale - 0.45) / 0.15),
    ghost: act === 'press' ? 0 : smooth((abs(scale - s.mark.scale) + abs(x - s.mark.x) * 0.02 - 0.1) / 0.15),
    clip,
    letters,
    number,
    check,
    dot,
  };
}

/** 학습 전에 앱을 켰을 때: 번쩍 깨서 두리번거리다 다시 잔다 */
export const PEEK_S = 4.3;
export type PeekFrame = { y: number; tilt: number; squash: number; lookX: number; open: number; z: number };
export function peekFrame(t: number, tilt: number, shut: number): PeekFrame {
  'worklet';
  const awake = tween(t, [[0.35, 0], [0.5, 1], [2.7, 1], [3.3, 0.45], [3.55, 0.55], [4.1, 0]]);
  const u = (t - 0.55) / 0.36;
  const ready = (t - 0.42) / 0.13;
  return {
    y: u > 0 && u < 1 ? -44 * u * (1 - u) : 0,
    tilt: tilt * (1 - awake),
    squash: u < 0 ? (ready > 0 ? 0.15 * Math.sin(Math.PI * ready) : 0) : u < 1 ? 0 : settle(t - 0.91),
    lookX: tween(t, [[1, 0], [1.15, -110], [1.75, -110], [1.9, 70], [2.5, 70], [2.7, 0]]),
    open: Math.min(blinkAt(t, [1.45, 2.2]), shut + (1 - shut) * awake),
    z: t < 2 ? 1 - smooth((t - 0.1) / 0.2) : smooth((t - 4) / 0.3),
  };
}
