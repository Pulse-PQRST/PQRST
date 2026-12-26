// 프로필을 다시 불러온 결과 합치기. react를 안 불러서 node 테스트로 돌린다 (profile-state.test.ts)

/** 새로고침이 실패해도 이미 불러온 프로필이 있으면 그대로 쓴다. 오류 화면으로 바꾸면 모든 화면이 닫혀 퀴즈 결과와 쓰던 글이 사라진다 */
export function keepReady<S extends { status: string }>(prev: S, next: S): S {
  return next.status === 'error' && prev.status === 'ready' ? prev : next;
}
