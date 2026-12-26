// 앱을 열 때 저장된 세션을 어떻게 볼지. react를 안 불러서 node 테스트로 돌린다 (session-state.test.ts)

/**
 * getSession 결과 → ready · none(계정 없음) · offline(계정은 있는데 연결이 안 됨)
 * 토큰이 만료된 채 인터넷이 없으면 auth-js는 세션을 null로 주고 AuthRetryableFetchError를 붙인다. 저장된 세션은 그대로 있다.
 * 이걸 '계정 없음'으로 보면 쓰던 사람에게 온보딩이 나온다
 */
export function sessionStatus(session: unknown, error: { name?: string } | null | undefined): 'ready' | 'none' | 'offline' {
  if (session) return 'ready';
  return error?.name === 'AuthRetryableFetchError' ? 'offline' : 'none';
}

/** 가입·시작에서 저장된 계정을 이어서 써도 되는지. 이메일이 있는 계정은 이번 가입에서 만든 것만 (남의 설정을 덮어쓰지 않게) */
export function canReuseAccount(user: { id: string; email?: string }, createdId: string | null): boolean {
  return !user.email || user.id === createdId;
}
