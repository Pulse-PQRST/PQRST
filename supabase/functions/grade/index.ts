// POST /grade — 퀴즈 한 문제 결과 (F6)
//   { quiz_item_id, card_id, session_id?, answer_text?, self_rating?(플래시카드 1~4), latency_ms? }
//   → 200 { is_correct, rating, correct_answer, spelling_note, feedback, next_due }
//   채점 규칙·FSRS는 _shared/grade.ts. AI 문제(c·e)를 풀면 다음 문제를 응답 뒤 백그라운드로 만든다.
import { authenticateUser, background, json } from "../_shared/auth.ts";
import { meteredClaude } from "../_shared/llm.ts";
import { applyVerdict, generateNextItem, GradeError, judge, loadContext, parseGradeRequest } from "../_shared/grade.ts";
import { withCors } from "../_shared/cors.ts";

export default withCors({
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const auth = await authenticateUser(req);
    if (!auth.ok) return auth.response;
    const { admin, userId } = auth;

    try {
      const body = parseGradeRequest(await req.json().catch(() => null));
      const ctx = await loadContext(admin, userId, body);
      const claude = Deno.env.get("ANTHROPIC_API_KEY") ? meteredClaude(admin) : null;
      const v = await judge(ctx, body, claude);
      const { due } = await applyVerdict(admin, userId, ctx, body, v);
      if (claude) background(generateNextItem(admin, userId, ctx, claude), "grade");
      return json(200, {
        is_correct: v.is_correct,
        rating: v.rating,
        judged_by: v.judged_by,
        correct_answer: v.correct_answer,
        spelling_note: v.spelling_note,
        feedback: v.feedback,
        next_due: due,
      });
    } catch (e) {
      if (e instanceof GradeError) return json(e.status, { error: e.code });
      console.error(JSON.stringify({ fn: "grade", error: String(e) }));
      return json(500, { error: "internal" });
    }
  },
});
