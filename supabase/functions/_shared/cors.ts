// 브라우저(웹 배포, plan.md §11.1)에서 Edge Function을 부를 때 필요한 CORS.
//   - OPTIONS preflight → 204 + 허용 헤더 (인증 전에 답한다: preflight엔 apikey·Authorization이 없음)
//   - 나머지 응답 → 같은 응답에 Access-Control-Allow-Origin 등을 붙인다
//   쿠키를 쓰지 않고(인증은 apikey·Bearer 헤더) 응답에 비밀이 없어서 Origin은 '*'.
//   앱(iOS)·공유 확장은 CORS를 보지 않으므로 영향 없음.
//   @supabase/server를 import하지 않는 순수 함수 (테스트에서 바로 쓴다)

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  // supabase-js functions.invoke: apikey·authorization·content-type·x-client-info(+x-region), 공유 시트: x-capture-token
  "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info, x-region, x-capture-token",
  "Access-Control-Max-Age": "86400",
};

type Handler = { fetch(req: Request): Promise<Response> | Response };

export function withCors(handler: Handler): { fetch(req: Request): Promise<Response> } {
  return {
    async fetch(req: Request): Promise<Response> {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
      const res = await handler.fetch(req);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    },
  };
}
