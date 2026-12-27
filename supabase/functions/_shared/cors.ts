// 브라우저에서 Edge Function을 부를 때 필요한 CORS. 앱(iOS)·공유 확장은 CORS를 보지 않음.
//   - OPTIONS preflight는 인증 전에 204로 답한다 (preflight엔 apikey·Authorization이 없음)
//   - 쿠키를 쓰지 않고(인증은 apikey·Bearer 헤더) 응답에 비밀이 없어서 Origin은 '*'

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
      await drain(req);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
    },
  };
}

/**
 * 본문을 읽지 않고 거절하면(401 등) Edge 런타임이 가끔 연결을 놓쳐 응답이 오지 않는다. 남은 본문을 끝까지 읽고 답한다.
 * 받아 두지 않고 흘려보내서 큰 사진이어도 메모리를 쓰지 않는다
 */
export async function drain(req: Request): Promise<void> {
  if (!req.body || req.bodyUsed) return;
  await req.body.pipeTo(new WritableStream()).catch(() => {});
}
