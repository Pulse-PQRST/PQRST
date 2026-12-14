// POST /define  { expression, sentence?, lang }  — 5-4 직접 입력에서 후보에 없는 표현의 뜻을 채운다 (plan.md §12-H #19)
//   → 200 { expression, base_form, meaning, details: {reading, cefr, grammar, tip, pos} }
//   앱은 결과를 고칠 수 있게 보여주고, /confirm에 senses[].details로 넘긴다. 실패(422·502)면 앱이 뜻을 직접 받는다.
//   인증: apikey(publishable) + Authorization: Bearer <사용자 JWT>
import { authenticateUser, json } from "../_shared/auth.ts";
import { LlmError } from "../_shared/anthropic.ts";
import { define, DefineError, parseDefineRequest } from "../_shared/define.ts";
import { meteredClaude } from "../_shared/llm.ts";
import { withCors } from "../_shared/cors.ts";

export default withCors({
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const auth = await authenticateUser(req);
    if (!auth.ok) return auth.response;
    const { admin, userId } = auth;

    try {
      const body = parseDefineRequest(await req.json().catch(() => null));
      const [{ data: ul }, { data: prof }] = await Promise.all([
        admin.from("user_languages").select("level").eq("user_id", userId).eq("lang", body.lang).maybeSingle(),
        admin.from("profiles").select("level, native_lang").eq("id", userId).single(),
      ]);
      const result = await define(
        body,
        { level: ul?.level ?? prof?.level ?? "A1", nativeLang: prof?.native_lang ?? "ko", userId },
        meteredClaude(admin),
      );
      return json(200, result);
    } catch (e) {
      if (e instanceof DefineError) return json(e.status, { error: e.code });
      if (e instanceof LlmError) return json(502, { error: `llm_${e.code}` });
      console.error(JSON.stringify({ fn: "define", error: String(e) }));
      return json(500, { error: "internal" });
    }
  },
});
