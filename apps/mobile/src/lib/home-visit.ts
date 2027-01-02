// 홈의 마스코트가 언제 움직일지 — 앱을 켠 동안만 기억한다 (components/home/HomeShow.tsx)
//   React Native를 import하지 않음 (mascot-home.test.ts가 node로 바로 읽음)

/** 그냥 들른 것이면 이 안에는 다시 나오지 않는다 */
const REST_MS = 10 * 60 * 1000;

let greeted = false;
let studied = false;
let last = -Infinity;

/** 앱을 켜고 홈을 처음 보는지 */
export const isFirstVisit = () => !greeted;
export const markGreeted = () => {
  greeted = true;
};
/** 세트나 카드 연습을 끝까지 했다. 다음에 홈에 오면 쉬는 시간과 상관없이 나온다 */
export const markStudied = () => {
  studied = true;
};
/** 홈에 올 때마다 한 번 부른다 */
export function takeStudied(): boolean {
  const was = studied;
  studied = false;
  return was;
}
export const mayVisit = (now: number, afterStudy: boolean) => afterStudy || now - last >= REST_MS;
/** 마스코트가 움직였다 */
export const markShown = (now: number) => {
  last = now;
};
