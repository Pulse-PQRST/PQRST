// POST /confirm  { capture_id, items: Selection[] }  — 검토 탭에서 저장 (F5, F7)
//   items: { candidate_id?, expression, base_form?, context_sentence?, edited?, senses: [{ meaning, index?, matched_sense_id? }] }
//     candidate_id가 없으면 직접 입력. matched_sense_id가 있으면 재저장(문맥 +1, Again)
//   응답 200 { items: [{ expression_id, expression, outcome: new|new_sense|resaved, senses }] }
//   선택하지 않은 후보는 버려지고 capture.reviewed_at이 찍힌다. 새 뜻의 첫 AI 문제는 응답 뒤 백그라운드.
import { background } from "../_shared/background.ts";
import { confirmCandidates, parseSelections } from "../_shared/confirm.ts";
import { meteredClaude } from "../_shared/llm.ts";
import { UUID_RE } from "../_shared/db.ts";
import { json } from "../_shared/http.ts";
import { userEndpoint } from "../_shared/user_endpoint.ts";

export default userEndpoint("confirm", async (req, { admin, userId }) => {
  const body = await req.json().catch(() => null);
  const captureId = body?.capture_id;
  if (typeof captureId !== "string" || !UUID_RE.test(captureId)) return json(400, { error: "invalid_capture_id" });
  const selections = parseSelections(body);
  const claude = Deno.env.get("ANTHROPIC_API_KEY") ? meteredClaude(admin) : null;
  const result = await confirmCandidates(admin, userId, captureId, selections, {
    markReviewed: true,
    claude,
    schedule: (task) => background(task, "quiz_items"),
  });
  return json(200, result);
});
