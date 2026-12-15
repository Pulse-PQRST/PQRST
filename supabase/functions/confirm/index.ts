// POST /confirm  { capture_id, items: Selection[] }  — 검토 탭에서 저장 (F5, F7)
//   items: { candidate_id?, expression, base_form?, context_sentence?, edited?, senses: [{ meaning, index?, matched_sense_id? }] }
//     candidate_id가 없으면 직접 입력. matched_sense_id가 있으면 재저장(문맥 +1, Again)
//   응답 200 { items: [{ expression_id, expression, outcome: new|new_sense|resaved, senses }] }
//   선택하지 않은 후보는 버려지고 capture.reviewed_at이 찍힌다. 새 뜻의 첫 AI 문제는 응답 뒤 백그라운드.
import { authenticateUser, background, json } from "../_shared/auth.ts";
import { confirmCandidates, ConfirmError, parseSelections } from "../_shared/confirm.ts";
import { meteredClaude } from "../_shared/llm.ts";
import { withCors } from "../_shared/cors.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default withCors({
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const auth = await authenticateUser(req);
    if (!auth.ok) return auth.response;

    try {
      const body = await req.json().catch(() => null);
      const captureId = body?.capture_id;
      if (typeof captureId !== "string" || !UUID_RE.test(captureId)) return json(400, { error: "invalid_capture_id" });
      const selections = parseSelections(body);
      const claude = Deno.env.get("ANTHROPIC_API_KEY") ? meteredClaude(auth.admin) : null;
      const result = await confirmCandidates(auth.admin, auth.userId, captureId, selections, {
        markReviewed: true,
        claude,
        schedule: (task) => background(task, "quiz_items"),
      });
      return json(200, result);
    } catch (e) {
      if (e instanceof ConfirmError) return json(e.status, { error: e.code });
      console.error(JSON.stringify({ fn: "confirm", error: String(e) }));
      return json(500, { error: "internal" });
    }
  },
});
