// 서버 시계 — 폰 시계가 몇 분 틀려도 서버가 적은 시각과 비교할 수 있게, 응답의 Date로 차이를 잰다
let offset = 0;

/** 서버 시각으로 지금 (ms). 응답을 받기 전에는 폰 시계 */
export const serverNow = () => Date.now() + offset;

/** 응답을 받을 때마다 시계 차이를 다시 잰다. Date는 초 단위라 1초쯤 틀릴 수 있다 */
export function timedFetch(run: typeof fetch): typeof fetch {
  return async (input, init) => {
    const res = await run(input, init);
    const server = Date.parse(res.headers.get('date') ?? '');
    if (!Number.isNaN(server)) offset = server - Date.now();
    return res;
  };
}
