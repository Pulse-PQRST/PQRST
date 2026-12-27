// POST /grade — 퀴즈 한 문제 결과 (F6)
//   { quiz_item_id, card_id, session_id?, answer_text?, self_rating?(플래시카드 1~4), latency_ms?, hint_used?(작문), request_id? }
//   → 200 { is_correct, rating, correct_answer, spelling_note, feedback, next_due }
//   같은 request_id로 다시 오면 복습을 또 기록하지 않고 처음 결과를 돌려준다.
//   모자란 새 문장(c)과 다음 작문(e)을 응답 뒤 백그라운드로 만든다.
import { background } from "../_shared/background.ts";
import { meteredClaude } from "../_shared/llm.ts";
import { applyVerdict, findGraded, judge, loadContext, parseGradeRequest } from "../_shared/grade.ts";
import { refillItems } from "../_shared/quiz_items.ts";
import { json } from "../_shared/http.ts";
import { userEndpoint } from "../_shared/user_endpoint.ts";

export default userEndpoint("grade", async (req, { admin, userId }) => {
  const body = parseGradeRequest(await req.json().catch(() => null));
  const done = await findGraded(admin, userId, body);
  if (done) return json(200, done);
  const ctx = await loadContext(admin, userId, body);
  const claude = Deno.env.get("ANTHROPIC_API_KEY") ? meteredClaude(admin) : null;
  const v = await judge(ctx, body, claude);
  const { result, repeated } = await applyVerdict(admin, userId, ctx, body, v);
  if (claude && !repeated) {
    background(refillItems(admin, userId, { ...ctx, sense_id: ctx.item.sense_id }, claude), "grade");
  }
  return json(200, result);
});
