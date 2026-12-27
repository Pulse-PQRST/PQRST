// Edge Function 응답 공통. @supabase/server를 import하지 않아 테스트에서도 쓴다

export const json = (status: number, body: unknown) => Response.json(body, { status });

/** 앱에 그대로 돌려줄 오류. code는 앱이 문구를 고르는 데 쓴다 */
export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

/** HttpError는 그 코드로, 그 밖의 오류는 기록하고 500 internal로. name은 로그의 fn */
export async function withErrors(name: string, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.code });
    console.error(JSON.stringify({ fn: name, error: String(e) }));
    return json(500, { error: "internal" });
  }
}
