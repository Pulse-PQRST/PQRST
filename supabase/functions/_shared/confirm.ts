// 검토에서 표현 확정 (F5), 재저장 (F7), 자동 저장 — 한 곳에서 처리한다.
//   TS: 선택을 검사하고, 재저장할 카드의 Again을 ts-fsrs로 계산하고, 문제(quiz_items)를 만든다
//   SQL: public.apply_confirm(p_user_id, p_payload) 한 번에 모든 행을 쓴다 (중간에 끊기지 않게, schema.md §5)
import type { SupabaseClient } from "@supabase/supabase-js";
import { type CardRow, Rating, review } from "./fsrs.ts";
import { blankOut } from "./text.ts";
import type { Practice } from "./prompts/extract_v1.ts";

// ---------------------------------------------------------------------------
// 입력 (앱 → /confirm)
// ---------------------------------------------------------------------------
export interface SelectionSense {
  meaning: string;
  /** candidates.senses의 몇 번째 뜻인지 (AI 문제 seed를 찾을 때). 직접 추가한 뜻은 없음 */
  index?: number | null;
  matched_sense_id?: string | null;
}

export interface Selection {
  candidate_id?: string | null; // 없으면 직접 입력(5-4)
  expression: string;
  base_form?: string | null;
  context_sentence?: string | null;
  senses: SelectionSense[];
  edited?: boolean;
}

/** DB의 candidates 행 중 필요한 칸 */
export interface CandidateRow {
  id: string;
  expression: string;
  base_form: string | null;
  pos: string | null;
  cefr_level: string | null;
  article: string | null;
  context_sentence: string | null;
  senses: { meaning: string; in_context: boolean; matched_sense_id: string | null }[];
  quiz_seed: (Practice & { index: number })[] | null;
  state: string;
}

export interface CaptureInfo {
  id: string;
  user_id: string;
  lang: string;
  source: string;
  source_app: string | null;
}

export class ConfirmError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

const MAX_ITEMS = 20;
const MAX_TEXT = 200;

/** 앱에서 온 본문 검사 */
export function parseSelections(body: unknown): Selection[] {
  // deno-lint-ignore no-explicit-any
  const items = (body as any)?.items;
  if (!Array.isArray(items)) throw new ConfirmError(400, "invalid_items");
  if (items.length > MAX_ITEMS) throw new ConfirmError(400, "too_many_items");
  const s = (v: unknown, max = MAX_TEXT) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  // deno-lint-ignore no-explicit-any
  return items.map((it: any) => {
    const expression = s(it?.expression);
    if (!expression) throw new ConfirmError(400, "empty_expression");
    const senses: SelectionSense[] = (Array.isArray(it?.senses) ? it.senses : [])
      // deno-lint-ignore no-explicit-any
      .map((x: any) => ({
        meaning: s(x?.meaning),
        index: Number.isInteger(x?.index) ? x.index : null,
        matched_sense_id: typeof x?.matched_sense_id === "string" ? x.matched_sense_id : null,
      }))
      .filter((x: SelectionSense) => x.meaning);
    if (!senses.length) throw new ConfirmError(400, "no_senses");
    return {
      candidate_id: typeof it?.candidate_id === "string" ? it.candidate_id : null,
      expression,
      base_form: s(it?.base_form) || null,
      context_sentence: s(it?.context_sentence, 500) || null,
      senses: senses.slice(0, 5),
      edited: it?.edited === true,
    };
  });
}

// ---------------------------------------------------------------------------
// 문제 만들기 (schema.md quiz_items: a·b·d는 저장 데이터로, c·e는 analyze의 seed로)
// ---------------------------------------------------------------------------
export interface QuizItemDraft {
  type: "flashcard" | "cloze_saved" | "cloze_ai" | "compose_saved" | "compose_ai";
  prompt: Record<string, unknown>;
  accepted_answers: string[];
  model_answer: string | null;
  uses_context: boolean;
}

export function buildQuizItems(
  expression: string,
  displayForm: string,
  meaning: string,
  article: string | null,
  sentence: string | null,
  seed: Practice | null,
): QuizItemDraft[] {
  const items: QuizItemDraft[] = [{
    type: "flashcard",
    prompt: { front: article ? `${article} ${displayForm}` : displayForm, back: meaning, hint: sentence },
    accepted_answers: [],
    model_answer: null,
    uses_context: false,
  }];
  const blank = sentence ? blankOut(sentence, expression) : null;
  if (blank) {
    items.push({
      type: "cloze_saved",
      prompt: { sentence: blank.text, hint: meaning },
      accepted_answers: [blank.answer],
      model_answer: blank.answer,
      uses_context: true,
    });
  }
  if (sentence) {
    items.push({
      type: "compose_saved",
      prompt: { instruction: `'${displayForm}'(${meaning})를 넣어 문장을 하나 만들어 보세요.`, context: sentence },
      accepted_answers: [],
      model_answer: sentence,
      uses_context: true,
    });
  }
  if (seed?.cloze) {
    items.push({
      type: "cloze_ai",
      prompt: { sentence: seed.cloze.sentence, translation: seed.cloze.translation, hint: meaning },
      accepted_answers: [seed.cloze.answer, ...seed.cloze.accepted_answers],
      model_answer: seed.cloze.answer,
      uses_context: false,
    });
  }
  if (seed?.compose) {
    items.push({
      type: "compose_ai",
      prompt: { instruction: seed.compose.prompt, hint: `${displayForm} — ${meaning}` },
      accepted_answers: [],
      model_answer: seed.compose.model_answer,
      uses_context: false,
    });
  }
  return items;
}

// ---------------------------------------------------------------------------
// payload (apply_confirm에 넘기는 모양)
// ---------------------------------------------------------------------------
export interface ConfirmPayload {
  capture_id: string;
  lang: string;
  source: string;
  source_app: string | null;
  mark_reviewed: boolean;
  discard_others: boolean;
  items: {
    candidate_id: string | null;
    expression: string;
    base_form: string | null;
    sentence: string | null;
    edited: boolean;
    manual: boolean;
    senses: {
      matched_sense_id: string | null;
      meaning: string;
      /** 원문에서 쓰인 뜻인지 — false면 DB가 문맥 문장을 비우고 저장 문맥 문제를 안 만듦 (plan.md §12-A #23 ②) */
      in_context: boolean;
      pos: string | null;
      cefr_level: string | null;
      article: string | null;
      resave: { card_id: string; card: Record<string, unknown>; log: Record<string, unknown> } | null;
      quiz_items: QuizItemDraft[];
    }[];
  }[];
}

export function buildPayload(
  capture: CaptureInfo,
  selections: Selection[],
  candidates: Map<string, CandidateRow>,
  cardsBySense: Map<string, CardRow & { id: string }>,
  opts: { markReviewed: boolean; discardOthers?: boolean; now?: Date },
): ConfirmPayload {
  const now = opts.now ?? new Date();
  return {
    capture_id: capture.id,
    lang: capture.lang,
    source: capture.source,
    source_app: capture.source_app,
    mark_reviewed: opts.markReviewed,
    discard_others: opts.discardOthers ?? opts.markReviewed,
    items: selections.map((sel) => {
      const cand = sel.candidate_id ? candidates.get(sel.candidate_id) : undefined;
      if (sel.candidate_id && !cand) throw new ConfirmError(404, "candidate_not_found");
      const sentence = sel.context_sentence ?? cand?.context_sentence ?? null;
      const displayForm = sel.base_form ?? sel.expression;
      return {
        candidate_id: cand?.id ?? null,
        expression: sel.expression,
        base_form: sel.base_form ?? null,
        sentence,
        edited: sel.edited === true,
        manual: !cand,
        senses: sel.senses.map((s) => {
          const seed = cand && s.index != null ? cand.quiz_seed?.find((q) => q.index === s.index) ?? null : null;
          const card = s.matched_sense_id ? cardsBySense.get(s.matched_sense_id) : undefined;
          let resave = null;
          if (card) {
            const r = review(card, Rating.Again, now);
            resave = { card_id: card.id, card: r.card as unknown as Record<string, unknown>, log: r.log };
          }
          // 후보의 '다른 뜻'(in_context=false)엔 원문 문장을 붙이지 않음. 직접 입력·재저장 뜻은 문맥 뜻으로 봄
          const inContext = cand && s.index != null ? (cand.senses[s.index]?.in_context ?? true) : true;
          return {
            matched_sense_id: s.matched_sense_id ?? null,
            meaning: s.meaning,
            in_context: inContext,
            pos: cand?.pos ?? null,
            cefr_level: cand?.cefr_level ?? null,
            article: cand?.article ?? null,
            resave,
            quiz_items: buildQuizItems(
              sel.expression,
              displayForm,
              s.meaning,
              cand?.article ?? null,
              inContext ? sentence : null,
              seed,
            ),
          };
        }),
      };
    }),
  };
}

/** 후보의 기본 선택 (자동 저장·재저장): 원문에서 쓰인 뜻만 */
export function defaultSelection(c: CandidateRow): Selection {
  const i = Math.max(0, c.senses.findIndex((s) => s.in_context));
  const s = c.senses[i];
  return {
    candidate_id: c.id,
    expression: c.expression,
    base_form: c.base_form,
    context_sentence: c.context_sentence,
    senses: [{ meaning: s.meaning, index: i, matched_sense_id: s.matched_sense_id }],
    edited: false,
  };
}

// ---------------------------------------------------------------------------
// DB 연결 (service role)
// ---------------------------------------------------------------------------
export interface ConfirmSummaryItem {
  expression_id: string;
  expression: string;
  outcome: "new" | "new_sense" | "resaved";
  senses: { sense_id: string; meaning: string; outcome: "new" | "resaved" }[];
}

export async function confirmCandidates(
  admin: SupabaseClient,
  userId: string,
  captureId: string,
  selections: Selection[] | "default",
  opts: { markReviewed: boolean; discardOthers?: boolean; onlyCandidateIds?: string[] },
): Promise<{ items: ConfirmSummaryItem[] }> {
  const { data: capture, error: e1 } = await admin.from("captures")
    .select("id, user_id, lang, source, source_app").eq("id", captureId).eq("user_id", userId).maybeSingle();
  if (e1) throw e1;
  if (!capture) throw new ConfirmError(404, "capture_not_found");

  const { data: cands, error: e2 } = await admin.from("candidates")
    .select("id, expression, base_form, pos, cefr_level, article, context_sentence, senses, quiz_seed, state")
    .eq("capture_id", captureId).eq("user_id", userId).order("position");
  if (e2) throw e2;
  const candidates = new Map((cands as CandidateRow[]).map((c) => [c.id, c]));
  for (const id of selections === "default" ? [] : selections.map((s) => s.candidate_id).filter(Boolean)) {
    if (candidates.get(id!)?.state === "saved") throw new ConfirmError(409, "already_saved");
  }

  const sels = selections === "default"
    ? (cands as CandidateRow[])
      .filter((c) => c.state === "pending" && (!opts.onlyCandidateIds || opts.onlyCandidateIds.includes(c.id)))
      .map(defaultSelection)
    : selections;
  if (!sels.length) return { items: [] };

  const matched = sels.flatMap((s) => s.senses.map((x) => x.matched_sense_id).filter(Boolean)) as string[];
  const cardsBySense = new Map<string, CardRow & { id: string }>();
  if (matched.length) {
    const { data: cards, error: e3 } = await admin.from("cards")
      .select(
        "id, sense_id, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review",
      )
      .eq("user_id", userId).in("sense_id", matched);
    if (e3) throw e3;
    // deno-lint-ignore no-explicit-any
    for (const c of cards as any[]) cardsBySense.set(c.sense_id, c);
  }

  const payload = buildPayload(capture as CaptureInfo, sels, candidates, cardsBySense, opts);
  const { data, error } = await admin.rpc("apply_confirm", { p_user_id: userId, p_payload: payload });
  if (error) throw error;
  return data as { items: ConfirmSummaryItem[] };
}
