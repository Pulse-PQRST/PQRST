// 보낼 사진의 크기 — React Native를 import하지 않음 (image-size.test.ts가 node로 바로 읽음)

export const MAX_SIDE = 1600;
// 스크롤 캡처처럼 아주 긴 사진은 긴 변을 1600px로 줄이면 글자가 6px쯤으로 뭉개진다. AI가 비슷한 다른 낱말로 지어내므로 모델이 받는 가장 큰 크기로 보낸다
const LONG_MAX_SIDE = 2576;
/** 휴대폰 화면 한 장은 2.2배쯤이다 */
const LONG_RATIO = 3;

/** 줄일 때 긴 변의 픽셀 수. 가로세로 비율만 보므로 이미 줄인 크기를 넣어도 된다 */
export function uploadMaxSide(width: number, height: number): number {
  return Math.max(width, height) > Math.min(width, height) * LONG_RATIO ? LONG_MAX_SIDE : MAX_SIDE;
}
