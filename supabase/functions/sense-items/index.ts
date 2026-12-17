// POST /sense-items  { sense_id }  — 9-3·9-4 '뜻 추가'(add_sense RPC) 뒤 문제 만들기 (12/17 결정: 예문을 AI 문제로)
//   1. 예문을 적었으면 그 예문으로 저장 문맥 문제(빈칸 b·작문 d) — 저장(confirm)과 같은 buildQuizItems
//   2. 첫 AI 문제(빈칸 c·작문 e) + 플래시카드 앞면 예문 — Haiku low 1회, 응답 뒤 백그라운드 (quiz_items.ts)
//   → 202. 실패해도 플래시카드(add_sense가 만든 것)는 있음
//   인증: apikey(publishable) + Authorization: Bearer <사용자 JWT>
import { authenticateUser, background, json } from "../_shared/auth.ts";
import { buildQuizItems } from "../_shared/confirm.ts";
import { meteredClaude } from "../_shared/llm.ts";
import { generateFirstAiItems } from "../_shared/quiz_items.ts";
import { withCors } from "../_shared/cors.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default withCors({
  async fetch(req: Request): Promise<Response> {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" });
    const auth = await authenticateUser(req);
    if (!auth.ok) return auth.response;
    const { admin, userId } = auth;

    const senseId = (await req.json().catch(() => null))?.sense_id;
    if (typeof senseId !== "string" || !UUID_RE.test(senseId)) return json(400, { error: "invalid_sense_id" });

    const { data: sense, error } = await admin.from("senses")
      .select(
        "id, meaning, grammar, reading, deleted_at, expressions(text, base_form), contexts(id, sentence, translation)",
      )
      .eq("id", senseId).eq("user_id", userId).maybeSingle();
    if (error) return json(500, { error: "internal" });
    if (!sense || sense.deleted_at) return json(404, { error: "sense_not_found" });

    const { data: existing } = await admin.from("quiz_items").select("type").eq("sense_id", senseId);
    const have = new Set((existing ?? []).map((r) => r.type as string));

    // deno-lint-ignore no-explicit-any
    const s = sense as any;
    const ctx = ((s.contexts ?? []) as { id: string; sentence: string | null; translation: string | null }[])
      .find((c) => c.sentence);
    if (ctx && !have.has("cloze_saved") && !have.has("compose_saved")) {
      const display = s.expressions?.base_form ?? s.expressions?.text ?? "";
      const rows = buildQuizItems(
        s.expressions?.text ?? display,
        display,
        s.meaning,
        s.grammar,
        s.reading,
        ctx.sentence,
        false,
        ctx.translation,
      )
        .filter((d) => d.type !== "flashcard")
        .map((d) => ({
          sense_id: senseId,
          user_id: userId,
          type: d.type,
          context_id: d.uses_context ? ctx.id : null,
          prompt: d.prompt,
          accepted_answers: d.accepted_answers,
          model_answer: d.model_answer,
        }));
      if (rows.length) {
        const ins = await admin.from("quiz_items").insert(rows);
        if (ins.error) console.error(JSON.stringify({ fn: "sense_items", error: ins.error.message }));
      }
    }

    if (!have.has("cloze_ai") && !have.has("compose_ai")) {
      background(generateFirstAiItems(admin, userId, [senseId], meteredClaude(admin)), "quiz_items");
    }
    return json(202, { sense_id: senseId });
  },
});
