// 추가 학습을 끝냈을 때 나오는 마스코트의 움직임 네 가지 (components/quiz/FinishShow.tsx). 끝낼 때마다 하나를 아무거나 고른다
//   시각(ms)을 넣으면 그때의 자리와 모양이 나온다. React Native를 import하지 않음 (mascot-finish.test.ts가 node로 바로 읽음)
//   하루에 여러 번 볼 수 있어서 3초 남짓에 끝낸다
import { clamp01, settle, smooth, spring } from './mascot-jump.ts';

/** stomp: 체크를 밟아 켜고 퇴장 / eat: 배운 표현을 받아먹기 / balloon: 체크를 풍선처럼 타고 내려와 퇴장 / roll: 체크를 굴려 오고 퇴장 */
export type Show = 'stomp' | 'eat' | 'balloon' | 'roll';
const SHOWS: Show[] = ['stomp', 'eat', 'balloon', 'roll'];
export const SHOW_MS: Record<Show, number> = { stomp: 3000, eat: 2500, balloon: 3400, roll: 3400 };
/** 체크가 켜지는 때. eat에는 체크가 없다 */
export const LIGHT_MS: Record<Show, number> = { stomp: 980, eat: 0, balloon: 1500, roll: 1720 };

/** 바로 전에 나온 것은 빼고 고른다. 받아먹을 표현이 없으면 eat도 뺀다. random은 0 이상 1 미만 */
export function pickShow(random: number, last: Show | null, hasWords: boolean): Show {
  const list = SHOWS.filter((s) => s !== last && (hasWords || s !== 'eat'));
  return list[Math.floor(random * list.length)];
}

/** 체크의 지름과, 다 끝난 뒤 바닥에서 떨어진 높이 (상자 높이 140의 한가운데) */
export const BADGE = 48;
const REST = -46;

export type FinishFrame = {
  /** 마스코트. x는 상자 한가운데에서, y는 바닥에서 잰다 (위가 음수) */
  x: number;
  y: number;
  tilt: number;
  sx: number;
  sy: number;
  lookX: number;
  lookY: number;
  open: number;
  /** 체크. turn은 구른 각도(라디안) */
  badgeX: number;
  badgeY: number;
  turn: number;
  pop: number;
  /** 풍선 줄의 길이 (0~1) */
  string: number;
  /** 풍선에 매달린 전체의 흔들림 */
  swayX: number;
  swayY: number;
  sway: number;
};

/** 정해진 때마다 정해진 값으로. 그 사이는 부드럽게 잇는다 */
export const tween = (t: number, list: [number, number][]) => {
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

type Hop = { at: number; ms: number; x: [number, number]; y: [number, number]; height: number };
const CROUCH_MS = 150;
/** 이어 뛰기. 앞으로는 일정한 속도로 가고 위아래만 중력을 받는다. sink: 밟고 선 체크가 지금 눌린 정도, left: 떠날 때 눌려 있던 정도 */
const hopPath = (list: Hop[], t: number, sink = 0, left = 0) => {
  'worklet';
  for (let i = 0; i < list.length; i++) {
    const h = list[i];
    const landed = i > 0 ? list[i - 1].at + list[i - 1].ms : null;
    if (t < h.at) {
      // 내려앉자마자 또 뛸 때는 내려앉은 뒤부터 웅크린다
      const crouch = landed === null ? CROUCH_MS : Math.min(CROUCH_MS, h.at - landed);
      const ready = clamp01((t - h.at + crouch) / crouch);
      return {
        x: h.x[0],
        y: h.y[0] + (h.y[0] < 0 ? sink : 0),
        squash: (landed === null ? 0 : settle(t - landed)) + 0.18 * Math.sin(Math.PI * ready),
      };
    }
    const u = (t - h.at) / h.ms;
    if (u < 1) {
      const off = clamp01(u * 6);
      // 덜 펴진 채로 뛰면 남은 눌림을 뜨면서 편다
      const rest = landed === null ? 0 : settle(h.at - landed);
      return {
        x: h.x[0] + (h.x[1] - h.x[0]) * u,
        y: (h.y[0] + (h.y[0] < 0 ? left : 0)) * (1 - u) + h.y[1] * u - 4 * h.height * u * (1 - u),
        squash: rest * (1 - off) - 0.1 * Math.abs(2 * u - 1) * off,
      };
    }
  }
  const end = list[list.length - 1];
  // 상자 밖이라 보이지 않는다. 뛰던 모양 그대로 둔다
  return { x: end.x[1], y: end.y[1], squash: -0.1 };
};

const still = (): FinishFrame => {
  'worklet';
  return {
    x: 0, y: 0, tilt: 0, sx: 1, sy: 1, lookX: 0, lookY: 0, open: 1,
    badgeX: 0, badgeY: REST, turn: 0, pop: 1, string: 0, swayX: 0, swayY: 0, sway: 0,
  };
};
const press = (f: FinishFrame, squash: number) => {
  'worklet';
  f.sx = 1 + squash * 0.85;
  f.sy = 1 - squash;
};

/** 상자 밖으로 다 나가는 거리. half는 상자 폭의 절반 */
const OUT = 28;

function stomp(t: number, half: number): FinishFrame {
  'worklet';
  const floor = -20;
  const top = -(BADGE - 1);
  const leave = 1650;
  const land = LIGHT_MS.stomp;
  const sinkAt = (ms: number) => {
    'worklet';
    return spring(ms, land, 9) + spring(ms, leave, 5);
  };
  const p = hopPath(
    [
      { at: 500, ms: land - 500, x: [-78, 0], y: [0, top], height: 34 },
      { at: leave, ms: 420, x: [0, 76], y: [top, 0], height: 22 },
      { at: 2200, ms: 480, x: [76, half + OUT], y: [0, 0], height: 30 },
    ],
    t,
    sinkAt(t),
    sinkAt(leave),
  );
  const f = still();
  f.x = p.x;
  f.y = floor + p.y;
  press(f, p.squash);
  f.open = tween(t, [[1270, 1], [1350, 0.1], [1460, 1]]);
  f.lookX = tween(t, [[1400, 0], [1600, 40]]);
  f.badgeY = floor + sinkAt(t) + (REST - floor) * smooth((t - 2560) / 440);
  return f;
}

/** i번째 표현을 삼키는 때 */
export const biteAt = (i: number) => {
  'worklet';
  return 640 + 400 * i;
};

/** words: 받아먹는 표현 수. 눈은 FinishShow가 움직인다 (다 먹고도 계속 깜빡인다) */
function eat(t: number, words: number): FinishFrame {
  'worklet';
  const wide: [number, number][] = [[0, 1]];
  const tall: [number, number][] = [[0, 1]];
  for (let i = 0; i < words; i++) {
    const at = biteAt(i);
    const before = 1 + 0.09 * i;
    const after = before + 0.09;
    wide.push([at - 110, before * 0.95], [at, after * 1.16], [at + 110, after * 0.96], [at + 190, after]);
    tall.push([at - 110, before * 1.07], [at, after * 0.82], [at + 110, after * 1.05], [at + 190, after]);
  }
  const end = biteAt(words - 1);
  const full = 1 + 0.09 * words;
  wide.push([end + 460, full], [end + 560, full * 1.07], [end + 700, 0.96], [end + 840, 1]);
  tall.push([end + 460, full], [end + 560, full * 0.87], [end + 700, 1.07], [end + 840, 1]);
  const f = still();
  f.y = -34;
  f.sx = tween(t, wide);
  f.sy = tween(t, tall);
  return f;
}

/** i번째 표현 쪽지. 오른쪽과 왼쪽에서 번갈아 날아와 작아지며 입으로 들어간다 */
export function slipFrame(t: number, i: number) {
  'worklet';
  const u = clamp01((t - biteAt(i) + 400) / 400);
  const p = u * u;
  const k = clamp01((p - 0.15) / 0.8);
  const side = i % 2 ? -1 : 1;
  return {
    x: side * 84 * (1 - k),
    y: -49 * (1 - k),
    tilt: side * 10 * (1 - k),
    scale: 1 - 0.8 * k,
    opacity: Math.min(1, p / 0.15, (1 - p) / 0.05),
  };
}

function balloon(t: number, half: number): FinishFrame {
  'worklet';
  const land = LIGHT_MS.balloon;
  const leave = 2200;
  const v = clamp01(t / land);
  const p = hopPath(
    [
      // 머리 위에 뜬 체크에 꼬리가 닿지 않게 처음에는 낮게 뛴다
      { at: leave, ms: 340, x: [0, 72], y: [0, 0], height: 9 },
      { at: 2660, ms: 480, x: [72, half + OUT], y: [0, 0], height: 30 },
    ],
    t,
  );
  const f = still();
  f.x = p.x;
  f.y = -14 + p.y;
  // 매달려 있을 때는 조금 길쭉하다
  press(f, p.squash + (t < land ? -0.1 * smooth((t - land + 200) / 200) : t < leave ? settle(t - land) : 0));
  f.lookX = tween(t, [[1750, 0], [1880, 12], [2120, 12], [2260, 40]]);
  f.lookY = tween(t, [[1750, 40], [1880, -50], [2120, -50], [2260, 0]]);
  f.open = tween(t, [[1940, 1], [2010, 0.1], [2100, 1]]);
  const s = (t - land) / 1000;
  const home = smooth((t - 2950) / 420);
  f.badgeX = 6 * (1 - home);
  f.badgeY = -74 + (s < 0 ? 0 : -7 * Math.exp(-2.6 * s) * Math.sin(2.2 * Math.PI * s)) * (1 - home) + (REST + 74) * home;
  f.pop = t > land && t < land + 260 ? 1 + 0.14 * Math.sin((Math.PI * (t - land)) / 260) : 1;
  f.string = 1 - smooth((t - land) / 200);
  f.swayX = 16 * Math.sin(v * Math.PI * 2.5) * (1 - v);
  f.swayY = -150 * Math.pow(1 - v, 1.6);
  f.sway = 9 * Math.cos(v * Math.PI * 2.5) * (1 - v);
  return f;
}

function roll(t: number, half: number): FinishFrame {
  'worklet';
  const stop = 1400;
  const hit = LIGHT_MS.roll;
  const leave = 2300;
  const floor = -38;
  const done = 1 - Math.pow(1 - clamp01(t / stop), 1.5);
  const way = 1 - done;
  const badge = 18 - (half + 64) * way;
  const shake = spring(t, hit, 7);
  // 체크를 세우고 한 걸음 물러났다가 몸으로 콩 부딪친다
  const back = smooth((t - stop - 40) / 160) * (1 - smooth((t - hit + 90) / 90));
  const lean = t < stop ? 15 * clamp01(way * 5) : t < hit ? -9 * back + 14 * smooth((t - hit + 90) / 90) : 14 * (1 - smooth((t - hit - 60) / 260));
  // 오른쪽은 체크가 막고 있다. 왔던 쪽으로 돌아간다
  const p = hopPath(
    [
      { at: leave, ms: 360, x: [0, -60], y: [0, 0], height: 18 },
      { at: 2760, ms: 460, x: [-60, -half - 12], y: [0, 0], height: 26 },
    ],
    t,
  );
  const f = still();
  f.x = badge - 37 - 8 * back + p.x;
  f.y = floor + p.y - 3.5 * Math.abs(Math.sin(done * Math.PI * 6)) * clamp01(way * 6);
  f.tilt = lean;
  press(f, p.squash + (t < stop ? 0.07 * Math.sin(done * Math.PI * 12) * clamp01(way * 6) : t > hit && t < leave ? settle(t - hit) * 0.7 + 0.07 * Math.exp((hit - t) / 25) : 0));
  f.lookX = tween(t, [[2100, 30], [2260, -50]]);
  f.open = tween(t, [[1920, 1], [1990, 0.1], [2090, 1]]);
  const home = smooth((t - 2980) / 400);
  f.badgeX = badge + shake - 18 * home;
  f.badgeY = floor + (REST - floor) * home;
  f.turn = (badge - 18 + shake) / (BADGE / 2);
  return f;
}

export function finishFrame(show: Show, t: number, half: number, words: number): FinishFrame {
  'worklet';
  if (show === 'eat') return eat(t, words);
  if (show === 'balloon') return balloon(t, half);
  if (show === 'roll') return roll(t, half);
  return stomp(t, half);
}
