// 검토에서 표현 확정 (F5), 재저장 (F7), 자동 저장 — 한 곳에서 처리한다.
//   TS: 선택을 검사하고, 재저장할 카드의 Again을 ts-fsrs로 계산하고, AI 없이 만드는 문제(a·b·d)를 만든다
//   SQL: public.apply_confirm(p_user_id, p_payload) 한 번에 모든 행을 쓴다 (중간에 끊기지 않게, schema.md §5)
//   저장 뒤: 새로 생긴 뜻의 AI 문제(c·e) 첫 문제를 백그라운드로 (#28, _shared/quiz_items.ts)
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallClaude } from "./anthropic.ts";
import { type CardRow, Rating, review } from "./fsrs.ts";
import { acceptedWithReading, blankOut } from "./text.ts";
import type { Grammar } from "./prompts/extract_v2.ts";
import { generateFirstAiItems } from "./quiz_items.ts";

// ---------------------------------------------------------------------------
// 입력 (앱 → /confirm)
// ---------------------------------------------------------------------------
/** 직접 입력(5-4)에서 define 함수가 채운 뜻 정보 — 후보 뜻이 아니면 여기서만 받는다 */
export interface SenseDetails {
  reading?: string | null;
  cefr?: string | null;
  grammar?: Grammar;
  tip?: string | null;
  pos?: string | null;
}

export interface SelectionSense {
  meaning: string;
  /** candidates.senses의 몇 번째 뜻인지 (난이도·문법·문맥 여부를 찾을 때). 직접 추가한 뜻은 없음 */
  index?: number | null;
  matched_sense_id?: string | null;
  details?: SenseDetails | null;
}

export interface Selection {
  candidate_id?: string | null; // 없으면 직접 입력(5-4)
  expression: string;
  base_form?: string | null;
  context_sentence?: string | null;
  senses: SelectionSense[];
  edited?: boolean;
}

/** candidates.senses 한 칸 (extract_v2, schema.md §8) */
export interface CandidateSense {
  meaning: string;
  reading?: string | null;
  cefr?: string | null;
  grammar?: Grammar | null;
  tip?: string | null;
  in_context: boolean;
  matched_sense_id: string | null;
}

/** DB의 candidates 행 중 필요한 칸 */
export interface CandidateRow {
  id: string;
  expression: string;
  base_form: string | null;
  kind: string | null;
  pos: string | null;
  context_sentence: string | null;
  context_translation: string | null;
  context_truncated: boolean;
  senses: CandidateSense[];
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
        details: parseDetails(x?.details),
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

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const GRAMMAR_KEYS = ["gender", "article", "plural", "verb_class", "adj_class", "measure_word"] as const;

export function cleanGrammar(v: unknown): Grammar {
  const out: Grammar = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const k of GRAMMAR_KEYS) {
    const x = (v as Record<string, unknown>)[k];
    if (typeof x === "string" && x.trim()) out[k] = x.trim().slice(0, 40);
  }
  return out;
}

function parseDetails(v: unknown): SenseDetails | null {
  if (!v || typeof v !== "object") return null;
  // deno-lint-ignore no-explicit-any
  const d = v as any;
  const opt = (x: unknown, max = 200) => (typeof x === "string" && x.trim() ? x.trim().slice(0, max) : null);
  return {
    reading: opt(d.reading, 100),
    cefr: LEVELS.includes(d.cefr) ? d.cefr : null,
    grammar: cleanGrammar(d.grammar),
    tip: opt(d.tip),
    pos: opt(d.pos, 20),
  };
}

// ---------------------------------------------------------------------------
// 문제 만들기 (schema.md quiz_items: a·b·d는 저장 데이터로 바로, c·e는 저장 뒤 백그라운드 — #28)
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
  grammar: Grammar | null | undefined,
  reading: string | null | undefined,
  sentence: string | null,
  truncated = false,
): QuizItemDraft[] {
  const article = grammar?.article ?? null;
  const items: QuizItemDraft[] = [{
    type: "flashcard",
    prompt: {
      front: article ? `${article} ${displayForm}` : displayForm,
      back: meaning,
      hint: sentence,
      ...(reading ? { reading } : {}),
    },
    accepted_answers: [],
    model_answer: null,
    uses_context: false,
  }];
  // 잘린 문장(스크린샷)은 저장 문맥 문제를 만들지 않음 (§14.1 is_truncated)
  if (!sentence || truncated) return items;
  const blank = blankOut(sentence, expression);
  if (blank) {
    items.push({
      type: "cloze_saved",
      prompt: { sentence: blank.text, hint: meaning },
      accepted_answers: acceptedWithReading(blank.answer, [displayForm], reading), // 읽기는 기본형의 것
      model_answer: blank.answer,
      uses_context: true,
    });
  }
  items.push({
    type: "compose_saved",
    prompt: { instruction: `'${displayForm}'(${meaning})를 넣어 문장을 하나 만들어 보세요.`, context: sentence },
    accepted_answers: [],
    model_answer: sentence,
    uses_context: true,
  });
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
    kind: string | null;
    sentence: string | null;
    translation: string | null;
    is_truncated: boolean;
    edited: boolean;
    manual: boolean;
    senses: {
      matched_sense_id: string | null;
      meaning: string;
      /** 원문에서 쓰인 뜻인지 — false면 DB가 문맥 문장을 비우고 저장 문맥 문제를 안 만듦 (plan.md §12-A #23 ②) */
      in_context: boolean;
      pos: string | null;
      cefr_level: string | null;
      grammar: Grammar;
      reading: string | null;
      tip: string | null;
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
      // 앱이 문장을 따로 보내지 않으면 후보의 문맥 그대로 (번역·잘림도). 앱이 고친 문장이면 번역은 버림
      const sentence = sel.context_sentence ?? cand?.context_sentence ?? null;
      const sameSentence = !!cand && sentence === cand.context_sentence;
      const translation = sameSentence ? cand!.context_translation ?? null : null;
      const truncated = sameSentence ? cand!.context_truncated === true : false;
      const displayForm = sel.base_form ?? sel.expression;
      return {
        candidate_id: cand?.id ?? null,
        expression: sel.expression,
        base_form: sel.base_form ?? null,
        kind: cand?.kind ?? null,
        sentence,
        translation,
        is_truncated: truncated,
        edited: sel.edited === true,
        manual: !cand,
        senses: sel.senses.map((s) => {
          const cs = cand && s.index != null ? cand.senses[s.index] : undefined;
          const d = s.details ?? null;
          const card = s.matched_sense_id ? cardsBySense.get(s.matched_sense_id) : undefined;
          let resave = null;
          if (card) {
            const r = review(card, Rating.Again, now);
            resave = { card_id: card.id, card: r.card as unknown as Record<string, unknown>, log: r.log };
          }
          // 후보의 '다른 뜻'(in_context=false)엔 원문 문장을 붙이지 않음. 직접 입력·재저장 뜻은 문맥 뜻으로 봄
          const inContext = cs ? (cs.in_context ?? true) : true;
          // 뜻 글자를 고쳤으면(§13.5) 후보 뜻의 tip은 버림 — 다른 뜻 설명일 수 있음
          const meaningEdited = !!cs && cs.meaning !== s.meaning;
          const grammar = cleanGrammar(cs?.grammar ?? d?.grammar);
          const reading = cs?.reading ?? d?.reading ?? null;
          return {
            matched_sense_id: s.matched_sense_id ?? null,
            meaning: s.meaning,
            in_context: inContext,
            pos: cand?.pos ?? d?.pos ?? null,
            cefr_level: cs?.cefr ?? d?.cefr ?? null,
            grammar,
            reading,
            tip: meaningEdited ? null : cs?.tip ?? d?.tip ?? null,
            resave,
            quiz_items: buildQuizItems(
              sel.expression,
              displayForm,
              s.meaning,
              grammar,
              reading,
              inContext ? sentence : null,
              truncated,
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

export interface ConfirmOptions {
  markReviewed: boolean;
  discardOthers?: boolean;
  onlyCandidateIds?: string[];
  /** 새 뜻의 첫 AI 문제(c·e)를 만들 LLM — 없으면 만들지 않음 (다음 next_item이 채움) */
  claude?: CallClaude | null;
  /** 응답 뒤 계속 돌릴 작업을 넘기는 곳 (EdgeRuntime.waitUntil). 없으면 기다림 */
  schedule?: (task: Promise<unknown>) => void;
}

export async function confirmCandidates(
  admin: SupabaseClient,
  userId: string,
  captureId: string,
  selections: Selection[] | "default",
  opts: ConfirmOptions,
): Promise<{ items: ConfirmSummaryItem[] }> {
  const { data: capture, error: e1 } = await admin.from("captures")
    .select("id, user_id, lang, source, source_app").eq("id", captureId).eq("user_id", userId).maybeSingle();
  if (e1) throw e1;
  if (!capture) throw new ConfirmError(404, "capture_not_found");

  const { data: cands, error: e2 } = await admin.from("candidates")
    .select(
      "id, expression, base_form, kind, pos, context_sentence, context_translation, context_truncated, senses, state",
    )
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
  const result = data as { items: ConfirmSummaryItem[] };

  // #28: 새로 생긴 뜻의 첫 AI 문제 (c·e) — 저장 응답을 기다리게 하지 않음
  const newSenseIds = result.items.flatMap((it) => it.senses.filter((x) => x.outcome === "new").map((x) => x.sense_id));
  if (opts.claude && newSenseIds.length) {
    const task = generateFirstAiItems(admin, userId, newSenseIds, opts.claude);
    if (opts.schedule) opts.schedule(task);
    else await task.catch((e) => console.error(JSON.stringify({ fn: "quiz_items", error: String(e) })));
  }
  return result;
}
