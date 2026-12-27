// 검토 확정(F5)·재저장(F7)·자동 저장을 한 곳에서 처리
//   TS: 선택 검사, 재저장 카드의 Again 계산(ts-fsrs), AI 없이 만드는 문제(a·b·d)
//   SQL: apply_confirm 한 번에 모든 행을 쓴다 (중간에 끊기지 않게)
//   저장 뒤: 새 뜻의 첫 AI 문제(c·e)를 백그라운드로 (quiz_items.ts)
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CallClaude } from "./anthropic.ts";
import { type CardRow, Rating, review } from "./fsrs.ts";
import {
  acceptedWithReading,
  blankOut,
  normalizeExpression,
  sameMeaning,
  straightQuotes,
  withArticle,
} from "./text.ts";
import { cleanGrammar, type Grammar, LEVELS, TOPICS } from "./prompts/common.ts";
import { generateSentences } from "./quiz_items.ts";

// --- 입력 (앱 → /confirm) ---
/** 직접 입력에서 define 함수가 채운 뜻 정보 — 후보 뜻이 아니면 여기서만 받는다 */
export interface SenseDetails {
  reading?: string | null;
  cefr?: string | null;
  grammar?: Grammar;
  tip?: string | null;
  pos?: string | null;
  /** define이 제안한 기본 태그. 답이 없으면 null */
  tags?: string[] | null;
}

export interface SelectionSense {
  meaning: string;
  /** candidates.senses의 몇 번째 뜻인지 (난이도·문법·문맥 여부를 찾을 때). 직접 추가한 뜻은 없음 */
  index?: number | null;
  matched_sense_id?: string | null;
  details?: SenseDetails | null;
}

export interface Selection {
  candidate_id?: string | null; // 없으면 직접 입력
  expression: string;
  base_form?: string | null;
  context_sentence?: string | null;
  senses: SelectionSense[];
  edited?: boolean;
  /** 검토에서 정한 태그 전부. 기본 태그는 key, 내 태그는 id. 없으면(옛 앱, 자동 저장) 제안한 태그를 그대로 쓴다 */
  tags?: string[] | null;
}

export interface CandidateSense {
  meaning: string;
  reading?: string | null;
  cefr?: string | null;
  grammar?: Grammar | null;
  tip?: string | null;
  in_context: boolean;
  matched_sense_id: string | null;
}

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
  tags: string[] | null;
  state: string;
}

export interface CaptureInfo {
  id: string;
  user_id: string;
  lang: string;
  source: string;
  source_app: string | null;
  reviewed_at?: string | null;
}

export class ConfirmError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

const MAX_ITEMS = 60;
const MAX_TEXT = 200;
/** 기본 태그 6개와 내 태그 30개 */
const MAX_TAGS = 36;

export function parseSelections(body: unknown): Selection[] {
  // deno-lint-ignore no-explicit-any
  const items = (body as any)?.items;
  if (!Array.isArray(items)) throw new ConfirmError(400, "invalid_items");
  if (items.length > MAX_ITEMS) throw new ConfirmError(400, "too_many_items");
  const s = (v: unknown, max = MAX_TEXT) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  // deno-lint-ignore no-explicit-any
  return items.map((it: any) => {
    const expression = straightQuotes(s(it?.expression));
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
      base_form: straightQuotes(s(it?.base_form)) || null,
      context_sentence: s(it?.context_sentence, 500) || null,
      senses: senses.slice(0, 5),
      edited: it?.edited === true,
      tags: Array.isArray(it?.tags)
        ? [...new Set<string>(it.tags.map((x: unknown) => s(x, 40)).filter(Boolean))].slice(0, MAX_TAGS)
        : null,
    };
  });
}

export { cleanGrammar, LEVELS };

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
    tags: Array.isArray(d.tags) ? [...TOPICS, "slang"].filter((k) => d.tags.includes(k)) : null,
  };
}

// --- 문제 만들기: a·b·d는 저장 데이터로 바로, c·e는 저장 뒤 백그라운드 ---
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
  /** 문장 번역. 퀴즈에서 빈칸 문장 아래에 보인다 */
  translation: string | null = null,
): QuizItemDraft[] {
  const items: QuizItemDraft[] = [{
    type: "flashcard",
    prompt: {
      front: withArticle(grammar?.article, displayForm),
      back: meaning,
      hint: sentence,
      ...(reading ? { reading } : {}),
    },
    accepted_answers: [],
    model_answer: null,
    uses_context: false,
  }];
  // 잘린 문장(스크린샷)은 저장 문맥 문제를 만들지 않음
  if (!sentence || truncated) return items;
  // 저장한 글자 그대로 먼저, 없으면 기본형 (gave up으로 저장한 표현에 give up 예문)
  const blank = blankOut(sentence, expression) ?? blankOut(sentence, displayForm);
  if (blank) {
    items.push({
      type: "cloze_saved",
      prompt: { sentence: blank.text, hint: meaning, ...(translation ? { translation } : {}) },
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

// --- apply_confirm payload ---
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
    /** null이면 새 문장을 만들 때 고른다. ai는 제안을 그대로 둔 것, user는 직접 붙인 것 */
    tags: { ref: string; source: "ai" | "user" }[] | null;
    senses: {
      matched_sense_id: string | null;
      meaning: string;
      /** 원문에서 쓰인 뜻인지 — false면 DB가 문맥 문장을 비우고 저장 문맥 문제를 안 만듦 */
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

/** 저장할 태그. 이미 있던 표현에는 DB가 user만 더한다 (confirm_with_tags) */
function tagsOf(sel: Selection, cand: CandidateRow | undefined): ConfirmPayload["items"][number]["tags"] {
  const suggested = cand ? cand.tags : sel.senses.find((s) => s.details?.tags)?.details?.tags;
  const refs = sel.tags ?? suggested;
  return refs?.map((ref) => ({ ref, source: suggested?.includes(ref) ? "ai" : "user" })) ?? null;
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
      // 직접 입력은 같은 문장에서 나온 후보의 번역을 쓴다
      const from = sameSentence
        ? cand
        : cand || !sentence
        ? undefined
        : [...candidates.values()].find((c) => c.context_sentence === sentence);
      const translation = from?.context_translation ?? null;
      const truncated = from?.context_truncated === true;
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
        tags: tagsOf(sel, cand),
        senses: sel.senses.map((s) => {
          const cs = cand && s.index != null ? cand.senses[s.index] : undefined;
          const d = s.details ?? null;
          const card = s.matched_sense_id ? cardsBySense.get(s.matched_sense_id) : undefined;
          let resave = null;
          // 한 번도 안 본 카드는 잊은 것이 아니다. 문맥만 더하고 플래시카드부터 나오게 둔다
          if (card && card.state !== 0) {
            const r = review(card, Rating.Again, now);
            resave = { card_id: card.id, card: r.card as unknown as Record<string, unknown>, log: r.log };
          }
          // 후보의 '다른 뜻'(in_context=false)엔 원문 문장을 붙이지 않음. 직접 입력·재저장 뜻은 문맥 뜻으로 봄
          const inContext = cs ? (cs.in_context ?? true) : true;
          // 뜻 글자를 고쳤으면 후보 뜻의 tip은 버림 — 다른 뜻 설명일 수 있음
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
              inContext ? translation : null,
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

// --- 저장 직전 중복 확인 ---
/** 내 목록에서 찾은 같은 표현 (find_owned_senses). owned는 같은 표기, 표기만 다른 것, 일본어 가나·한자 순서 */
export interface OwnedMatch {
  key: string;
  owned: { id: string; senses: { id: string; meaning: string }[] }[];
}

const formOf = (s: Selection) => s.base_form ?? s.expression;

/** 뜻의 읽기 (일본어 가나·한자를 맞출 때). 후보의 것이 먼저, 직접 입력은 define이 채운 것 */
function readingsOf(s: Selection, candidates: Map<string, CandidateRow>): string[] {
  const cand = s.candidate_id ? candidates.get(s.candidate_id) : undefined;
  return s.senses.map((x) => (x.index != null ? cand?.senses[x.index]?.reading : null) ?? x.details?.reading ?? "")
    .filter(Boolean);
}

/**
 * 짝을 못 찾은 뜻을 지금 내 목록과 한 번 더 맞춰 본다 (AI 없이 글자로만). matches는 selections와 같은 순서
 *   직접 입력은 분석을 거치지 않고, 검토를 기다리는 동안 다른 캡처에서 같은 뜻을 저장했을 수도 있다
 *   - 같은 표현에 같은 뜻이 있으면 그 뜻의 재저장으로 바꾼다
 *   - 한 번에 저장하는 것끼리 같은 뜻이면 앞의 것만 남긴다
 *   - 검토에서 뜻을 고쳤으면 고친 글이 사라지지 않게 전체가 같을 때만 같은 뜻으로 본다
 */
export function matchOwnedSenses(
  selections: Selection[],
  matches: OwnedMatch[],
  candidates: Map<string, CandidateRow>,
): Selection[] {
  const taken = new Map<string, SelectionSense[]>();
  return selections.map((sel, i) => {
    const { key, owned } = matches[i];
    const before = taken.get(key) ?? [];
    taken.set(key, before);
    const cand = sel.candidate_id ? candidates.get(sel.candidate_id) : undefined;
    const same = (s: SelectionSense, meaning: string) => {
      const original = cand && s.index != null ? cand.senses[s.index]?.meaning : undefined;
      const edited = original !== undefined && original !== s.meaning;
      return edited ? normalizeExpression(meaning) === normalizeExpression(s.meaning) : sameMeaning(meaning, s.meaning);
    };
    // 저장은 한 표현으로만 들어간다. AI가 짝지은 뜻이 있으면 그 표현, 없으면 같은 뜻이 있는 첫 표현
    const aiMatched = sel.senses.map((s) => s.matched_sense_id).filter(Boolean);
    const home = aiMatched.length
      ? owned.find((e) => e.senses.some((m) => aiMatched.includes(m.id)))
      : owned.find((e) => e.senses.some((m) => sel.senses.some((s) => same(s, m.meaning))));
    const mine = home?.senses ?? [];
    // AI가 짝지은 뜻이 먼저 자리를 차지한다
    const usedIds = new Set([...before.map((s) => s.matched_sense_id), ...aiMatched].filter(Boolean));
    const senses: SelectionSense[] = [];
    for (const s of sel.senses) {
      if (s.matched_sense_id) {
        if (!before.some((b) => b.matched_sense_id === s.matched_sense_id)) senses.push(s);
        continue;
      }
      if ([...before, ...senses].some((b) => same(s, b.meaning))) continue;
      const hit = mine.find((m) => normalizeExpression(m.meaning) === normalizeExpression(s.meaning)) ??
        mine.find((m) => same(s, m.meaning));
      if (hit && usedIds.has(hit.id)) continue;
      if (hit) usedIds.add(hit.id);
      senses.push(hit ? { ...s, matched_sense_id: hit.id } : s);
    }
    before.push(...senses);
    return { ...sel, senses };
  }).filter((sel) => sel.senses.length);
}

/**
 * 이 캡처에서 이미 저장한 것을 다시 보낸 부분을 뺀다. 저장은 됐는데 응답을 못 받고 [저장]을 또 누른 경우다.
 * 빼지 않으면 직접 입력한 뜻이 '또 만난 단어'가 되어 방금 만든 카드에 Again이 기록된다
 *   savedHere: 이 캡처의 문맥이 붙은 뜻
 */
export function splitRepeats(sels: Selection[], savedHere: Set<string>): { rest: Selection[]; repeated: Selection[] } {
  const rest: Selection[] = [];
  const repeated: Selection[] = [];
  for (const sel of sels) {
    const senses = sel.candidate_id ? sel.senses : sel.senses.filter((s) => !savedHere.has(s.matched_sense_id ?? ""));
    if (senses.length) rest.push({ ...sel, senses });
    else repeated.push(sel);
  }
  return { rest, repeated };
}

// --- DB 연결 (service role) ---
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
    .select("id, user_id, lang, source, source_app, reviewed_at").eq("id", captureId).eq("user_id", userId)
    .maybeSingle();
  if (e1) throw e1;
  if (!capture) throw new ConfirmError(404, "capture_not_found");

  const { data: cands, error: e2 } = await admin.from("candidates")
    .select(
      "id, expression, base_form, kind, pos, context_sentence, context_translation, context_truncated, senses, tags, state",
    )
    .eq("capture_id", captureId).eq("user_id", userId).order("position");
  if (e2) throw e2;
  const candidates = new Map((cands as CandidateRow[]).map((c) => [c.id, c]));
  // 검토를 끝낸 글의 저장이 또 오면 앞의 저장이 이미 된 것이다 (응답을 못 받고 다시 누름)
  const done: Selection[] = [];
  if (selections !== "default") {
    const isSaved = (s: Selection) => !!s.candidate_id && candidates.get(s.candidate_id)?.state === "saved";
    if (!capture.reviewed_at && selections.some(isSaved)) throw new ConfirmError(409, "already_saved");
    done.push(...selections.filter(isSaved));
    selections = selections.filter((s) => !isSaved(s));
  }
  const already = (list: Selection[]): ConfirmSummaryItem[] =>
    list.map((s) => ({ expression_id: "", expression: formOf(s), outcome: "new", senses: [] }));

  const picked = selections === "default"
    ? (cands as CandidateRow[])
      .filter((c) => c.state === "pending" && (!opts.onlyCandidateIds || opts.onlyCandidateIds.includes(c.id)))
      .map(defaultSelection)
    : selections;
  if (!picked.length) return { items: already(done) };

  const { data: matches, error: eOwned } = await admin.rpc("find_owned_senses", {
    p_user_id: userId,
    p_lang: capture.lang,
    p_items: picked.map((s) => ({ text: formOf(s), readings: readingsOf(s, candidates) })),
  });
  if (eOwned) throw eOwned;
  let sels = matchOwnedSenses(picked, matches as OwnedMatch[], candidates);

  const typed = sels.filter((s) => !s.candidate_id).flatMap((s) => s.senses.map((x) => x.matched_sense_id))
    .filter(Boolean) as string[];
  if (typed.length) {
    const { data: here, error: eHere } = await admin.from("contexts").select("sense_id")
      .eq("user_id", userId).eq("capture_id", captureId).in("sense_id", typed);
    if (eHere) throw eHere;
    const { rest, repeated } = splitRepeats(sels, new Set(here.map((c) => c.sense_id as string)));
    sels = rest;
    done.push(...repeated);
  }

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
  const { data, error } = await admin.rpc("confirm_with_tags", { p_user_id: userId, p_payload: payload });
  if (error) throw error;
  const result = data as { items: ConfirmSummaryItem[] };

  // 새 뜻의 첫 AI 문제(c·e) — 저장 응답을 기다리게 하지 않음
  const newSenseIds = result.items.flatMap((it) => it.senses.filter((x) => x.outcome === "new").map((x) => x.sense_id));
  if (opts.claude && newSenseIds.length) {
    const task = generateSentences(admin, userId, newSenseIds, opts.claude);
    if (opts.schedule) opts.schedule(task);
    else await task.catch((e) => console.error(JSON.stringify({ fn: "quiz_items", error: String(e) })));
  }
  return { items: [...result.items, ...already(done)] };
}
