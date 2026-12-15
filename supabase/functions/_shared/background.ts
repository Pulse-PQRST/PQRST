// 응답 뒤에도 계속 돌릴 작업 (EdgeRuntime.waitUntil). 런타임이 없으면(테스트) 그냥 돌게 둔다.
//   @supabase/server를 import하지 않는 곳에서도 쓰려고 auth.ts와 따로 둔다
export function background(task: Promise<unknown>, fn: string): void {
  const safe = task.catch((e) => console.error(JSON.stringify({ fn, background_error: String(e) })));
  // deno-lint-ignore no-explicit-any
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(safe);
}
