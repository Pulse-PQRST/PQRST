// 마스코트가 요일 점을 밟고 와서 공중제비로 오늘 점이 되는 움직임 (components/quiz/StreakRoll.tsx)
//   시각(ms)을 넣으면 그때의 자리와 모양이 나온다. React Native를 import하지 않음 (mascot-jump.test.ts가 node로 바로 읽음)
//   앞으로는 일정한 속도로 가고 위아래만 중력을 받는다. 가로에도 easing을 걸면 꼭대기에서 멈췄다 떨어져 끊겨 보인다

/** at: 뛰는 때, ms: 떠 있는 시간, height: 뛰는 높이, from: 떠나는 점. 늘 바로 옆 점으로 간다 */
const HOPS = [
  { at: 400, ms: 330, height: 17, from: 3 },
  { at: 840, ms: 330, height: 17, from: 4 },
  { at: 1290, ms: 640, height: 46, from: 5 },
];
const LAST = 2;
/** 오늘 점이 되는 때. 숫자, 진동이 여기에 맞춘다 */
export const LAND_MS = 1930;
/** 점의 출렁임까지 다 가라앉는 때 */
export const JUMP_MS = 2900;
/** 웅크리는 시간 */
const CROUCH_MS = 110;

export const clamp01 = (v: number) => {
  'worklet';
  return Math.min(1, Math.max(0, v));
};
export const smooth = (v: number) => {
  'worklet';
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
/** 밟히면 내려갔다가 튀어 오르며 가라앉는다 */
export const spring = (t: number, since: number, size: number) => {
  'worklet';
  const s = (t - since) / 1000;
  return s < 0 ? 0 : size * Math.exp(-8 * s) * Math.sin(6 * Math.PI * s);
};

/** 점이 아래로 눌린 정도 */
export function dotSink(dot: number, t: number): number {
  'worklet';
  let y = 0;
  for (let i = 0; i <= LAST; i++) {
    const h = HOPS[i];
    if (h.from === dot) y += spring(t, h.at, 3.5);
    if (h.from + 1 === dot) y += spring(t, h.at + h.ms, i === LAST ? 9 : 7);
  }
  return y;
}

/** 오늘 점이 채워질 때 한 번 커진다 */
export function dotPop(t: number): number {
  'worklet';
  const u = (t - LAND_MS) / 260;
  return u > 0 && u < 1 ? 1 + 0.32 * Math.sin(Math.PI * u) : 1;
}

/** 내려앉은 뒤 눌렸다 펴지는 정도. 뛰던 모양(-0.1)에서 이어진다 */
export const settle = (ms: number) => {
  'worklet';
  const s = ms / 1000;
  return 0.26 * Math.exp(-9 * s) * Math.sin(6 * Math.PI * s) - 0.1 * Math.exp(-40 * s);
};

export type JumpPose = {
  /** 몇 번째 점 위인지 (뛰는 동안은 소수) */
  dot: number;
  /** 점 위에서 떨어진 거리. 위가 음수 */
  y: number;
  /** 0이면 점 위에 선 자리, 1이면 점과 한가운데가 겹친 자리 */
  sink: number;
  /** 몸이 눌린 정도. 음수면 길쭉해진다 */
  squash: number;
  /** 공중제비를 돈 각도 */
  turn: number;
  /** 0이면 따옴표, 1이면 꼬리까지 말려 동그랗다 */
  curl: number;
  /** 점 크기로 줄어든 정도 */
  shrink: number;
  /** 눈을 감은 정도 */
  shut: number;
  /** 감은 눈까지 사라진 정도 */
  eyesGone: number;
};

export function jumpPose(t: number): JumpPose {
  'worklet';
  const pose: JumpPose = { dot: HOPS[0].from, y: 0, sink: 0, squash: 0, turn: 0, curl: 0, shrink: 0, shut: 0, eyesGone: 0 };
  const last = (t - HOPS[LAST].at) / HOPS[LAST].ms;
  pose.turn = 360 * smooth((last - 0.06) / 0.84);
  pose.curl = smooth((last - 0.34) / 0.5);
  pose.shrink = smooth((last - 0.55) / 0.4);
  pose.shut = smooth((last + 0.12) / 0.14);
  pose.eyesGone = smooth((last - 0.66) / 0.16);

  for (let i = 0; i <= LAST; i++) {
    const h = HOPS[i];
    if (t < h.at) {
      // 점 위에 서 있다. 막 내려앉았으면 눌렸다 펴지고, 곧 뛸 거면 웅크린다
      pose.dot = h.from;
      pose.y = dotSink(h.from, t);
      if (i > 0) pose.squash = settle(t - HOPS[i - 1].at - HOPS[i - 1].ms);
      const ready = (t - h.at + CROUCH_MS) / CROUCH_MS;
      if (ready > 0) pose.squash += 0.16 * Math.sin(Math.PI * ready);
      return pose;
    }
    const u = (t - h.at) / h.ms;
    if (u < 1) {
      pose.dot = h.from + u;
      pose.y = dotSink(h.from, h.at) * (1 - u) - 4 * h.height * u * (1 - u);
      // 덜 펴진 채로 뛰면 남은 눌림을 뜨면서 편다
      const left = i > 0 ? settle(h.at - HOPS[i - 1].at - HOPS[i - 1].ms) : 0;
      const off = clamp01(u * 6);
      pose.squash = left * (1 - off);
      if (i === LAST) pose.sink = u;
      else pose.squash -= 0.1 * Math.abs(2 * u - 1) * off;
      return pose;
    }
  }
  pose.dot = HOPS[LAST].from + 1;
  pose.sink = 1;
  return pose;
}
