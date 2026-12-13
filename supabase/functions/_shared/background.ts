// 응답 뒤에도 계속 돌릴 작업 (EdgeRuntime.waitUntil). 테스트·로컬처럼 런타임이 없으면 그냥 돌게 둔다.
//   auth.ts(@supabase/server)를 import하지 않는 곳(analyze·confirm)에서도 쓰려고 따로 둔다
export function background(task: Promise<unknown>, fn: string): void {
  const safe = task.catch((e) => console.error(JSON.stringify({ fn, background_error: String(e) })));
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(safe);
}
