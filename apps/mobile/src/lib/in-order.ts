// 저장을 한 줄로 세우기 — 앞의 것이 끝나야 다음 것이 시작한다. react를 안 불러서 node 테스트로 돌린다 (in-order.test.ts)

/** 돌려준 함수로 부른 일은 부른 순서대로 하나씩 한다. 앞의 일이 실패해도 다음 일은 한다 */
export function createQueue(): <T>(job: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (job) => {
    const run = last.then(job);
    last = run.catch(() => {});
    return run;
  };
}
