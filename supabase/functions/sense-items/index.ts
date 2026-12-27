// POST /sense-items  { sense_id }  — '뜻 추가'(add_sense RPC)와 뜻 고치기 뒤에 그 뜻의 문제를 만든다. 모두 응답 뒤 백그라운드
//   1. 사용자가 적은 뜻이면 읽기·문법·난이도를 채운다 (define, Haiku low 1회)
//   2. 예문을 적었으면 그 예문으로 저장 문맥 문제(빈칸 b·작문 d) — 저장(confirm)과 같은 buildQuizItems
//   3. 새 문장 빈칸(c) 5개·작문(e) + 플래시카드 앞면 예문 — Haiku low 1회 (quiz_items.ts). 이미 있으면 안 만든다
//   → 202. 실패해도 플래시카드(add_sense가 만든 것)는 있음
//   인증: apikey(publishable) + Authorization: Bearer <사용자 JWT>
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallClaude } from "../_shared/anthropic.ts";
import { authenticateUser, background, json } from "../_shared/auth.ts";
import { buildQuizItems } from "../_shared/confirm.ts";
import { define } from "../_shared/define.ts";
import { meteredClaude } from "../_shared/llm.ts";
import { generateSentences } from "../_shared/quiz_items.ts";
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

    const { data, error } = await admin.from("senses").select("id, deleted_at")
      .eq("id", senseId).eq("user_id", userId).maybeSingle();
    if (error) return json(500, { error: "internal" });
    if (!data || data.deleted_at) return json(404, { error: "sense_not_found" });

    background(makeItems(admin, userId, senseId), "sense_items");
    return json(202, { sense_id: senseId });
  },
});

async function makeItems(admin: SupabaseClient, userId: string, senseId: string): Promise<void> {
  const claude = meteredClaude(admin);
  const { data, error } = await admin.from("senses")
    .select(
      "id, meaning, grammar, reading, pos, cefr_level, expressions(text, base_form, lang), contexts(id, sentence, translation), quiz_items(type)",
    )
    .eq("id", senseId).eq("user_id", userId).single();
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  const s = data as any;
  const display: string = s.expressions?.base_form ?? s.expressions?.text ?? "";
  const ctx = ((s.contexts ?? []) as { id: string; sentence: string | null; translation: string | null }[])
    .find((c) => c.sentence);

  if (!s.pos && !s.cefr_level) {
    // 채우지 못해도 문제는 만든다
    const details = await fillDetails(admin, userId, s, display, ctx?.sentence ?? null, claude).catch((e) => {
      console.error(JSON.stringify({ fn: "sense_items", error: String(e) }));
      return null;
    });
    if (details) Object.assign(s, details);
  }

  const have = new Set((s.quiz_items as { type: string }[]).map((q) => q.type));
  if (ctx && !have.has("cloze_saved") && !have.has("compose_saved")) {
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

  await generateSentences(admin, userId, [senseId], claude);
}

/** 사용자가 적은 뜻에는 읽기와 관사가 없다. 뜻마다 다를 수 있어(橋·箸, le tour·la tour) 다른 뜻에서 베끼지 않고 묻는다 */
async function fillDetails(
  admin: SupabaseClient,
  userId: string,
  // deno-lint-ignore no-explicit-any
  s: any,
  expression: string,
  sentence: string | null,
  claude: CallClaude,
) {
  const lang: string = s.expressions?.lang;
  const [{ data: ul }, { data: prof }] = await Promise.all([
    admin.from("user_languages").select("level").eq("user_id", userId).eq("lang", lang).maybeSingle(),
    admin.from("profiles").select("level, native_lang").eq("id", userId).single(),
  ]);
  const { details } = await define(
    { expression, sentence, lang },
    { level: ul?.level ?? prof?.level ?? "A1", nativeLang: prof?.native_lang ?? "ko", userId },
    claude,
    s.meaning,
  );
  const patch = {
    pos: details.pos,
    cefr_level: details.cefr,
    reading: s.reading ?? details.reading,
    grammar: Object.keys(s.grammar ?? {}).length ? s.grammar : details.grammar,
  };
  const { error } = await admin.from("senses").update(patch).eq("id", s.id);
  if (error) throw error;
  return patch;
}
