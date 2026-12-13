// 퀴즈 한 문제 채점 (F6) — plan.md §2: 정답/오답 2단계, 악센트·띄어쓰기 차이는 정답 + 올바른 표기 표시
//   플래시카드: 사용자 자가 평가 그대로 (judged_by self)
//   빈칸: 규칙(looseKey) → 안 맞으면 Haiku low (judged_by llm)
//   작문: Haiku low (정답 여부 + 피드백 + 고친 문장). LLM 실패 시 표현이 들어 있으면 정답으로 (judged_by rule)
//   정답 → Good, 오답 → Again → ts-fsrs → apply_review. AI 문제를 풀면 다음 AI 문제를 백그라운드로 만든다.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallClaude } from "./anthropic.ts";
import { type CardRow, type Grade, Rating, review } from "./fsrs.ts";
import { acceptedWithReading, answerKey, looseKey, pinyinKey } from "./text.ts";
import * as gradeP from "./prompts/grade_v1.ts";
import * as nextP from "./prompts/next_item_v1.ts";

export type QuizType = "flashcard" | "cloze_saved" | "cloze_ai" | "compose_saved" | "compose_ai";

export interface GradeRequest {
  quiz_item_id: string;
  card_id: string;
  session_id: string | null;
  answer_text: string | null;
  self_rating: number | null;
  latency_ms: number | null;
}

export interface QuizItemRow {
  id: string;
  type: QuizType;
  sense_id: string;
  prompt: Record<string, unknown>;
  accepted_answers: string[];
  model_answer: string | null;
}

export interface GradeContext {
  item: QuizItemRow;
  card: CardRow & { id: string; sense_id: string };
  expression: string;
  meaning: string;
  lang: string;
  /** 뜻의 읽기 (ja 가나 · zh 병음) — 읽기로 맞힌 답에 원래 표기를 같이 보여줄 때 */
  reading?: string | null;
  /** llm_calls 기록용 */
  userId?: string | null;
}

export interface Verdict {
  is_correct: boolean | null;
  rating: Grade;
  judged_by: "rule" | "llm" | "self";
  correct_answer: string | null;
  /** 악센트·대소문자만 달랐을 때 보여줄 올바른 표기 */
  spelling_note: string | null;
  feedback: { text: string; corrected?: string } | null;
}

export class GradeError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

const RATINGS: Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];

export function parseGradeRequest(body: unknown): GradeRequest {
  // deno-lint-ignore no-explicit-any
  const b = body as any;
  const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
  if (!uuid(b?.quiz_item_id) || !uuid(b?.card_id)) throw new GradeError(400, "invalid_ids");
  return {
    quiz_item_id: b.quiz_item_id,
    card_id: b.card_id,
    session_id: uuid(b?.session_id) ? b.session_id : null,
    answer_text: typeof b?.answer_text === "string" ? b.answer_text.trim().slice(0, 500) : null,
    self_rating: Number.isInteger(b?.self_rating) ? b.self_rating : null,
    latency_ms: Number.isInteger(b?.latency_ms) && b.latency_ms >= 0 ? b.latency_ms : null,
  };
}

/**
 * 규칙 채점 — 악센트·대소문자·띄어쓰기·문장부호·전각/반각 무시 (§14.3)
 *   ja: 가타카나 = 히라가나, accepted에 읽기(reading)가 들어 있으면 가나로 쓴 답도 정답
 *   zh: 병음 답은 성조 무시 (xíng = xing2 = xing)
 */
export function ruleMatch(
  answer: string,
  accepted: string[],
  lang?: string,
): { ok: boolean; exact: boolean; match: string | null } {
  const a = answerKey(answer, lang);
  if (!a) return { ok: false, exact: false, match: null };
  const keys = (x: string) => lang === "zh" ? [looseKey(x), pinyinKey(x)] : [looseKey(x)];
  const hit = accepted.find((x) => keys(x).includes(a)) ?? null;
  return { ok: !!hit, exact: !!hit && hit.normalize("NFC").trim() === answer.normalize("NFC").trim(), match: hit };
}

export async function judge(ctx: GradeContext, req: GradeRequest, claude: CallClaude | null): Promise<Verdict> {
  const { item } = ctx;
  if (item.type === "flashcard") {
    const r = req.self_rating;
    if (r == null || r < 1 || r > 4) throw new GradeError(400, "self_rating_required");
    return {
      is_correct: null,
      rating: RATINGS[r - 1],
      judged_by: "self",
      correct_answer: null,
      spelling_note: null,
      feedback: null,
    };
  }

  const answer = req.answer_text ?? "";
  const verdict = (ok: boolean, by: Verdict["judged_by"], extra: Partial<Verdict> = {}): Verdict => ({
    is_correct: ok,
    rating: ok ? Rating.Good : Rating.Again,
    judged_by: by,
    correct_answer: item.model_answer ?? item.accepted_answers[0] ?? null,
    spelling_note: null,
    feedback: null,
    ...extra,
  });

  if (!answer) return verdict(false, "rule"); // '모르겠어요'

  if (item.type === "cloze_saved" || item.type === "cloze_ai") {
    const m = ruleMatch(answer, item.accepted_answers, ctx.lang);
    if (m.ok) {
      // 읽기(가나·병음)로 맞혔으면 원래 표기(漢字)를 같이 보여줌: "食べる (たべる)"
      const model = item.model_answer ?? item.accepted_answers[0] ?? m.match;
      const byReading = !!ctx.reading && m.match === ctx.reading && model !== m.match;
      return verdict(true, "rule", {
        correct_answer: byReading ? model : m.match,
        spelling_note: byReading ? `${model} (${ctx.reading})` : m.exact ? null : m.match,
      });
    }
    if (!claude) return verdict(false, "rule");
    try {
      const input: gradeP.GradeInput = {
        kind: "cloze",
        targetLang: ctx.lang,
        expression: ctx.expression,
        meaning: ctx.meaning,
        prompt: String(item.prompt.sentence ?? ""),
        modelAnswer: item.model_answer,
        accepted: item.accepted_answers,
        answer,
      };
      const res = await claude({
        system: gradeP.buildSystem(input),
        content: [{ type: "text", text: gradeP.buildUserText(input) }],
        schema: gradeP.CLOZE_SCHEMA,
        effort: "low",
        maxTokens: 2000,
        log: { fn: "grade", userId: ctx.userId ?? null, promptVersion: gradeP.PROMPT_VERSION },
      });
      // deno-lint-ignore no-explicit-any
      const j = res.json as any;
      return verdict(j?.correct === true, "llm", {
        correct_answer: typeof j?.correct_answer === "string" && j.correct_answer ? j.correct_answer : undefined,
        feedback: j?.feedback ? { text: String(j.feedback) } : null,
      });
    } catch {
      return verdict(false, "rule");
    }
  }

  // 작문
  // LLM이 없거나 실패했을 때만: 표현의 단어(어간 앞부분)가 답에 들어 있으면 정답으로
  const answerKey = looseKey(answer);
  const containsExpr = ctx.expression.split(/\s+/).filter((w) => looseKey(w).length >= 3)
    .every((w) => answerKey.includes(looseKey(w).slice(0, Math.min(4, looseKey(w).length))));
  if (!claude) return verdict(containsExpr, "rule");
  try {
    const input: gradeP.GradeInput = {
      kind: "compose",
      targetLang: ctx.lang,
      expression: ctx.expression,
      meaning: ctx.meaning,
      prompt: String(item.prompt.instruction ?? ""),
      modelAnswer: item.model_answer,
      accepted: [],
      answer,
    };
    const res = await claude({
      system: gradeP.buildSystem(input),
      content: [{ type: "text", text: gradeP.buildUserText(input) }],
      schema: gradeP.COMPOSE_SCHEMA,
      effort: "low",
      maxTokens: 3000,
      log: { fn: "grade", userId: ctx.userId ?? null, promptVersion: gradeP.PROMPT_VERSION },
    });
    // deno-lint-ignore no-explicit-any
    const j = res.json as any;
    return verdict(j?.correct === true, "llm", {
      correct_answer: item.model_answer,
      feedback: {
        text: String(j?.feedback ?? ""),
        corrected: typeof j?.corrected === "string" ? j.corrected : undefined,
      },
    });
  } catch {
    return verdict(containsExpr, "rule");
  }
}

// ---------------------------------------------------------------------------
// DB
// ---------------------------------------------------------------------------
export async function loadContext(admin: SupabaseClient, userId: string, req: GradeRequest): Promise<GradeContext> {
  const { data: item, error } = await admin.from("quiz_items")
    .select("id, type, sense_id, prompt, accepted_answers, model_answer, status")
    .eq("id", req.quiz_item_id).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!item) throw new GradeError(404, "quiz_item_not_found");
  const { data: card, error: e2 } = await admin.from("cards")
    .select(
      "id, sense_id, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review",
    )
    .eq("id", req.card_id).eq("user_id", userId).maybeSingle();
  if (e2) throw e2;
  if (!card || card.sense_id !== item.sense_id) throw new GradeError(404, "card_not_found");
  const { data: sense, error: e3 } = await admin.from("senses")
    .select("meaning, reading, expressions(text, base_form, lang)").eq("id", item.sense_id).single();
  if (e3) throw e3;
  // deno-lint-ignore no-explicit-any
  const ex = (sense as any).expressions;
  return {
    item: item as QuizItemRow,
    card: card as GradeContext["card"],
    expression: ex.base_form ?? ex.text,
    meaning: sense.meaning,
    lang: ex.lang,
    reading: (sense as { reading?: string | null }).reading ?? null,
    userId,
  };
}

export async function applyVerdict(
  admin: SupabaseClient,
  userId: string,
  ctx: GradeContext,
  req: GradeRequest,
  v: Verdict,
  now = new Date(),
): Promise<{ due: string }> {
  const r = review(ctx.card, v.rating, now);
  const { error } = await admin.rpc("apply_review", {
    p_user_id: userId,
    p_payload: {
      card_id: ctx.card.id,
      quiz_item_id: ctx.item.id,
      session_id: req.session_id,
      rating: v.rating,
      is_correct: v.is_correct,
      judged_by: v.judged_by,
      // D9: 빈칸·작문 답 원문 (MVP 기간 한정), 플래시카드는 null
      answer_text: ctx.item.type === "flashcard" ? null : req.answer_text,
      feedback: v.feedback,
      fsrs_log: r.log,
      latency_ms: req.latency_ms,
      card: r.card,
    },
  });
  if (error) throw error;
  return { due: r.card.due };
}

/** AI 문제를 하나 쓰면 같은 유형의 다음 문제를 만든다 (low) */
export async function generateNextItem(
  admin: SupabaseClient,
  userId: string,
  ctx: GradeContext,
  claude: CallClaude,
): Promise<void> {
  const type = ctx.item.type;
  if (type !== "cloze_ai" && type !== "compose_ai") return;
  const { count } = await admin.from("quiz_items").select("id", { count: "exact", head: true })
    .eq("sense_id", ctx.item.sense_id).eq("type", type).eq("status", "ready");
  if ((count ?? 0) > 0) return;

  const { data: prev } = await admin.from("quiz_items").select("prompt")
    .eq("sense_id", ctx.item.sense_id).eq("type", type).order("created_at", { ascending: false }).limit(5);
  // 레벨은 그 언어의 user_languages (적응형 레벨 반영, §12-I ②), 없으면 profiles.level
  const [{ data: ul }, { data: profile }] = await Promise.all([
    admin.from("user_languages").select("level").eq("user_id", userId).eq("lang", ctx.lang).maybeSingle(),
    admin.from("profiles").select("level").eq("id", userId).single(),
  ]);
  const input: nextP.NextItemInput = {
    type,
    targetLang: ctx.lang,
    level: ul?.level ?? profile?.level ?? "A1",
    expression: ctx.expression,
    meaning: ctx.meaning,
    // deno-lint-ignore no-explicit-any
    previous: (prev ?? []).map((p: any) => String(p.prompt?.sentence ?? p.prompt?.instruction ?? "")).filter(Boolean),
  };
  const res = await claude({
    system: nextP.buildSystem(input),
    content: [{ type: "text", text: nextP.buildUserText(input) }],
    schema: type === "cloze_ai" ? nextP.CLOZE_SCHEMA : nextP.COMPOSE_SCHEMA,
    effort: "low",
    maxTokens: 2000,
    log: { fn: "next_item", userId, promptVersion: nextP.PROMPT_VERSION },
  });
  // deno-lint-ignore no-explicit-any
  const j = res.json as any;
  const row = type === "cloze_ai"
    ? (typeof j?.sentence === "string" && j.sentence.includes("___") && j.answer
      ? {
        prompt: { sentence: j.sentence, translation: j.translation ?? "", hint: ctx.meaning },
        accepted_answers: [
          ...acceptedWithReading(j.answer, [ctx.expression], ctx.reading),
          ...(Array.isArray(j.accepted_answers) ? j.accepted_answers : []),
        ],
        model_answer: j.answer,
      }
      : null)
    : (j?.prompt && j?.model_answer
      ? {
        prompt: { instruction: j.prompt, hint: `${ctx.expression} — ${ctx.meaning}` },
        accepted_answers: [],
        model_answer: j.model_answer,
      }
      : null);
  if (!row) return;
  const { error } = await admin.from("quiz_items").insert({
    sense_id: ctx.item.sense_id,
    user_id: userId,
    type,
    ...row,
  });
  if (error) throw error;
}
