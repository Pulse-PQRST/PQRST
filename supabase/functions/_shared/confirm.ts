// 검토 확정(F5)·재저장(F7)·자동 저장을 한 곳에서 처리
//   TS: 선택 검사, 재저장 카드의 Again 계산(ts-fsrs), AI 없이 만드는 문제(a·b·d)
//   SQL: apply_confirm 한 번에 모든 행을 쓴다 (중간에 끊기지 않게)
//   저장 뒤: 새 뜻의 첫 AI 문제(c·e)를 백그라운드로 (quiz_items.ts)
import type { SupabaseClient } from "@supabase/supabase-js";
import { type CallClaude, WAITING_MS } from "./anthropic.ts";
import { type CardRow, Rating, review } from "./fsrs.ts";
import {
  acceptedWithReading,
  blankOut,
  definiteArticle,
  looseKey,
  mostlyHangul,
  normalizeExpression,
  sameMeaning,
  straightQuotes,
  withArticle,
} from "./text.ts";
import { cleanGrammar, type Grammar, LEVELS, TOPICS } from "./prompts/common.ts";
import { generateSentences } from "./quiz_items.ts";
import { must } from "./db.ts";
import { HttpError } from "./http.ts";
import { ensureLearning } from "./learner.ts";
import { askSameSense, type MatchItem } from "./sense_match.ts";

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
  /** 이 뒤에 저장한 뜻은 분석이 못 봤다 (addedSince) */
  analysis_started_at?: string | null;
}

const MAX_ITEMS = 60;
/** 표현·뜻의 길이. 앱의 직접 입력 칸도 이만큼 받는다 */
export const MAX_TEXT = 200;
/** 읽는 법. 한자를 가나로 풀면 표현보다 길다 */
export const MAX_READING = 400;
/** 기본 태그 6개와 내 태그 30개 */
const MAX_TAGS = 36;

export function parseSelections(body: unknown): Selection[] {
  // deno-lint-ignore no-explicit-any
  const items = (body as any)?.items;
  if (!Array.isArray(items)) throw new HttpError(400, "invalid_items");
  if (items.length > MAX_ITEMS) throw new HttpError(400, "too_many_items");
  const s = (v: unknown, max = MAX_TEXT) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  // deno-lint-ignore no-explicit-any
  return items.map((it: any) => {
    const expression = straightQuotes(s(it?.expression));
    if (!expression) throw new HttpError(400, "empty_expression");
    const senses: SelectionSense[] = (Array.isArray(it?.senses) ? it.senses : [])
      // deno-lint-ignore no-explicit-any
      .map((x: any) => ({
        meaning: s(x?.meaning),
        index: Number.isInteger(x?.index) ? x.index : null,
        matched_sense_id: typeof x?.matched_sense_id === "string" ? x.matched_sense_id : null,
        details: parseDetails(x?.details),
      }))
      .filter((x: SelectionSense) => x.meaning);
    if (!senses.length) throw new HttpError(400, "no_senses");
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

function parseDetails(v: unknown): SenseDetails | null {
  if (!v || typeof v !== "object") return null;
  // deno-lint-ignore no-explicit-any
  const d = v as any;
  const opt = (x: unknown, max = 200) => (typeof x === "string" && x.trim() ? x.trim().slice(0, max) : null);
  return {
    reading: opt(d.reading, MAX_READING),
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

export interface QuizItemSource {
  /** 저장한 글자 그대로 (gave up) */
  expression: string;
  /** 기본형 (give up) */
  displayForm: string;
  meaning: string;
  grammar?: Grammar | null;
  reading?: string | null;
  sentence?: string | null;
  /** 화면에서 잘린 문장 */
  truncated?: boolean;
  /** 문장 번역. 퀴즈에서 빈칸 문장 아래에 보인다 */
  translation?: string | null;
}

export function buildQuizItems(source: QuizItemSource): QuizItemDraft[] {
  const { expression, displayForm, meaning, grammar, reading, sentence = null, truncated, translation } = source;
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
  // 예문이 표현 그 자체면(뜻 추가) 빈칸도 작문도 되지 못한다
  if (looseKey(sentence) === looseKey(displayForm)) return items;
  // 저장한 글자 그대로 먼저, 없으면 기본형 (gave up으로 저장한 표현에 give up 예문)
  const blank = blankOut(sentence, expression) ?? blankOut(sentence, displayForm);
  // 빈칸 말고 남는 글자가 없으면 내지 않는다 (Me quedé en blanco. → ___.)
  if (blank && looseKey(blank.text)) {
    items.push({
      type: "cloze_saved",
      prompt: { sentence: blank.text, hint: meaning, ...(translation ? { translation } : {}) },
      accepted_answers: acceptedWithReading(blank.answer, [displayForm], reading), // 읽기는 기본형의 것
      model_answer: blank.answer,
      uses_context: true,
    });
  }
  // 한국어 글에 섞여 있던 표현이면(회의에서 'low-hanging fruit'부터…) 문장이 모범 답안이 되지 못한다. 작문은 AI 문제로만 낸다
  if (mostlyHangul(blank?.text ?? sentence)) return items;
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

type PayloadItem = ConfirmPayload["items"][number];
type PayloadSense = PayloadItem["senses"][number];
type CardsBySense = Map<string, CardRow & { id: string }>;

/** 저장할 태그. 이미 있던 표현에는 DB가 user만 더한다 (confirm_with_tags) */
function tagsOf(sel: Selection, cand: CandidateRow | undefined): PayloadItem["tags"] {
  const suggested = cand ? cand.tags : sel.senses.find((s) => s.details?.tags)?.details?.tags;
  const refs = sel.tags ?? suggested;
  return refs?.map((ref) => ({ ref, source: suggested?.includes(ref) ? "ai" : "user" })) ?? null;
}

interface SavedContext {
  sentence: string | null;
  translation: string | null;
  truncated: boolean;
}

/** 표현과 같이 저장할 문장. 앱이 문장을 따로 보내지 않으면 후보의 문맥 그대로, 앱이 고친 문장이면 번역은 버린다 */
function contextOf(sel: Selection, cand: CandidateRow | undefined, candidates: CandidateRow[]): SavedContext {
  const sentence = sel.context_sentence ?? cand?.context_sentence ?? null;
  // 문장을 통째로 저장했으면 문맥이 없는 것으로 둔다. 문장 전체가 빈칸인 문제가 생기고 플래시카드에 같은 문장이 두 번 나온다
  if (sentence && looseKey(sentence) === looseKey(formOf(sel))) {
    return { sentence: null, translation: null, truncated: false };
  }
  // 직접 입력은 같은 문장에서 나온 후보의 번역을 쓴다
  const from = (cand ? [cand] : sentence ? candidates : []).find((c) => c.context_sentence === sentence);
  return {
    sentence,
    translation: from?.context_translation ?? null,
    truncated: from?.context_truncated === true,
  };
}

/** 이미 있는 뜻을 또 저장할 때 그 카드에 남길 '다시'. 한 번도 안 본 카드는 잊은 것이 아니라서 문맥만 더하고 플래시카드부터 나오게 둔다 */
function resaveOf(card: (CardRow & { id: string }) | undefined, now: Date): PayloadSense["resave"] {
  if (!card || card.state === 0) return null;
  const r = review(card, Rating.Again, now);
  return { card_id: card.id, card: r.card as unknown as Record<string, unknown>, log: r.log };
}

/** 뜻 하나. 뜻 정보는 후보의 것이 먼저, 후보에 없는 뜻이면 define이 채운 것(details) */
function payloadSense(
  sel: Selection,
  s: SelectionSense,
  cand: CandidateRow | undefined,
  context: SavedContext,
  resave: PayloadSense["resave"],
  lang: string,
): PayloadSense {
  const cs = cand && s.index != null ? cand.senses[s.index] : undefined;
  const d = s.details;
  // 후보의 '다른 뜻'(in_context=false)엔 원문 문장을 붙이지 않음. 직접 입력·재저장 뜻은 문맥 뜻으로 봄
  const inContext = cs?.in_context ?? true;
  // 뜻 글자를 고쳤으면 후보 뜻의 tip은 버림 — 다른 뜻 설명일 수 있음
  const meaningEdited = !!cs && cs.meaning !== s.meaning;
  const grammar = cleanGrammar(cs?.grammar ?? d?.grammar);
  if (grammar.article) grammar.article = definiteArticle(lang, grammar.article, formOf(sel));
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
    quiz_items: buildQuizItems({
      expression: sel.expression,
      displayForm: formOf(sel),
      meaning: s.meaning,
      grammar,
      reading,
      sentence: inContext ? context.sentence : null,
      truncated: context.truncated,
      translation: inContext ? context.translation : null,
    }),
  };
}

export function buildPayload(
  capture: CaptureInfo,
  selections: Selection[],
  candidates: Map<string, CandidateRow>,
  cardsBySense: CardsBySense,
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
    items: selections.map((sel): PayloadItem => {
      const cand = sel.candidate_id ? candidates.get(sel.candidate_id) : undefined;
      if (sel.candidate_id && !cand) throw new HttpError(404, "candidate_not_found");
      const context = contextOf(sel, cand, [...candidates.values()]);
      return {
        candidate_id: cand?.id ?? null,
        expression: sel.expression,
        base_form: sel.base_form ?? null,
        kind: cand?.kind ?? null,
        sentence: context.sentence,
        translation: context.translation,
        is_truncated: context.truncated,
        edited: sel.edited === true,
        manual: !cand,
        tags: tagsOf(sel, cand),
        senses: sel.senses.map((s) =>
          payloadSense(sel, s, cand, context, resaveOf(cardsBySense.get(s.matched_sense_id ?? ""), now), capture.lang)
        ),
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
 * 짝을 못 찾은 뜻을 지금 내 목록과 한 번 더 맞춰 본다 (AI 없이 글자로만. 그래도 못 찾은 것은 unseenMatches). matches는 selections와 같은 순서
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
 * AI에게 같은 뜻인지 물을 것 — 분석이 시작된 뒤에 같은 표현이 저장됐는데 글자로는 짝을 못 찾은 후보 뜻.
 * 분석이 이미 본 뜻은 다시 묻지 않는다. 직접 입력과 검토에서 고친 뜻도 묻지 않는다 (적은 글이 사라지지 않게)
 *   sels: matchOwnedSenses의 답. matches는 고른 것(picked)과 같은 순서. newer: 분석이 시작된 뒤에 생긴 뜻
 */
export function unseenMatches(
  sels: Selection[],
  picked: Selection[],
  matches: OwnedMatch[],
  candidates: Map<string, CandidateRow>,
  newer: Set<string>,
): MatchItem[] {
  const items: MatchItem[] = [];
  for (const sel of sels) {
    const cand = sel.candidate_id ? candidates.get(sel.candidate_id) : undefined;
    if (!cand) continue;
    const used = new Set(sel.senses.map((s) => s.matched_sense_id));
    const owned = matches[picked.findIndex((p) => p.candidate_id === cand.id)]?.owned ?? [];
    const saved = owned.flatMap((e) => e.senses).filter((s) => newer.has(s.id) && !used.has(s.id))
      .map((s) => ({ sense_id: s.id, meaning: s.meaning }));
    if (!saved.length) continue;
    for (const s of sel.senses) {
      if (s.matched_sense_id || s.index == null || cand.senses[s.index]?.meaning !== s.meaning) continue;
      items.push({
        key: `${cand.id}:${s.index}`,
        expression: formOf(sel),
        meaning: s.meaning,
        context: cand.context_sentence ?? "",
        saved,
      });
    }
  }
  return items;
}

/** AI가 찾은 짝을 붙인다. 한 뜻에는 하나만 */
export function withMatches(sels: Selection[], found: Map<string, string>): Selection[] {
  return sels.map((sel) => {
    const used = new Set(sel.senses.map((s) => s.matched_sense_id).filter(Boolean));
    return {
      ...sel,
      senses: sel.senses.map((s) => {
        const id = s.matched_sense_id ? undefined : found.get(`${sel.candidate_id}:${s.index}`);
        if (!id || used.has(id)) return s;
        used.add(id);
        return { ...s, matched_sense_id: id };
      }),
    };
  });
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

/**
 * AI가 짝지은 뜻이 그 뒤에 지워졌으면 짝을 푼다. 그대로 두면 같은 뜻을 다시 저장해 둔 것을 못 보고 하나 더 만든다
 *   live: 지금 살아 있는 뜻
 */
export function clearRemoved(sels: Selection[], live: Set<string>): Selection[] {
  const dead = (s: SelectionSense) => !!s.matched_sense_id && !live.has(s.matched_sense_id);
  return sels.map((sel) => ({
    ...sel,
    senses: sel.senses.map((s) => (dead(s) ? { ...s, matched_sense_id: null } : s)),
  }));
}

// --- DB 연결 (service role) ---
export interface ConfirmSummaryItem {
  expression_id: string;
  expression: string;
  outcome: "new" | "new_sense" | "resaved";
  senses: { sense_id: string; meaning: string; outcome: "new" | "resaved" }[];
}

interface AiOptions {
  /** 새 뜻의 첫 AI 문제(c·e)를 만들 LLM — 없으면 만들지 않음 (다음 채점 때 채움) */
  claude: CallClaude | null;
  /** 응답 뒤 계속 돌릴 작업을 넘기는 곳 (EdgeRuntime.waitUntil) */
  schedule: (task: Promise<unknown>) => void;
}

/** 검토 탭의 [저장]. 고르지 않은 후보는 버리고 검토를 끝낸 것으로 표시한다 */
export async function confirmReviewed(
  admin: SupabaseClient,
  userId: string,
  captureId: string,
  selections: Selection[],
  ai: AiOptions,
): Promise<{ items: ConfirmSummaryItem[] }> {
  const { capture, candidates } = await loadCapture(admin, userId, captureId);
  // 검토를 끝낸 글의 저장이 또 오면 앞의 저장이 이미 된 것이다 (응답을 못 받고 다시 누름)
  const isSaved = (s: Selection) => !!s.candidate_id && candidates.get(s.candidate_id)?.state === "saved";
  const saved = selections.filter(isSaved);
  if (!capture.reviewed_at && saved.length) throw new HttpError(409, "already_saved");
  const picked = selections.filter((s) => !isSaved(s));
  const { items, repeated } = picked.length
    ? await saveSelections(admin, capture, candidates, picked, { markReviewed: true, discardOthers: true }, ai)
    : { items: [], repeated: [] };
  // 이미 저장된 것도 답에 넣는다. 옛 앱은 답에 있는 수로 저장됐는지 본다
  const already = [...saved, ...repeated].map((s): ConfirmSummaryItem => ({
    expression_id: "",
    expression: formOf(s),
    outcome: "new",
    senses: [],
  }));
  return { items: [...items, ...already] };
}

/** 분석 뒤 자동 저장. 검토를 기다리는 후보를 원문에서 쓰인 뜻으로 저장하고, 검토는 끝내지 않는다 */
export async function autoConfirm(
  admin: SupabaseClient,
  userId: string,
  captureId: string,
  opts: { candidateIds?: string[]; discardOthers: boolean },
  ai: AiOptions,
): Promise<void> {
  const { capture, candidates } = await loadCapture(admin, userId, captureId);
  const picked = [...candidates.values()]
    .filter((c) => c.state === "pending" && (!opts.candidateIds || opts.candidateIds.includes(c.id)))
    .map(defaultSelection);
  if (!picked.length) return;
  const save = { markReviewed: false, discardOthers: opts.discardOthers };
  await saveSelections(admin, capture, candidates, picked, save, ai);
}

/** 이 중 지우지 않은 뜻 */
export async function liveSenses(admin: SupabaseClient, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const live = must(
    await admin.from("senses").select("id, expressions!inner(id)")
      .in("id", ids).is("deleted_at", null).is("expressions.deleted_at", null),
  ) as { id: string }[];
  return new Set(live.map((s) => s.id));
}

async function loadCapture(
  admin: SupabaseClient,
  userId: string,
  captureId: string,
): Promise<{ capture: CaptureInfo; candidates: Map<string, CandidateRow> }> {
  const { data: capture, error: e1 } = await admin.from("captures")
    .select("id, user_id, lang, source, source_app, reviewed_at, analysis_started_at").eq("id", captureId).eq(
      "user_id",
      userId,
    )
    .is("purged_at", null) // 다른 기기에서 지운 글. 후보의 내용이 비어 있다
    .maybeSingle();
  if (e1) throw e1;
  if (!capture) throw new HttpError(404, "capture_not_found");
  const rows = must(
    await admin.from("candidates")
      .select(
        "id, expression, base_form, kind, pos, context_sentence, context_translation, context_truncated, senses, tags, state",
      )
      .eq("capture_id", captureId).eq("user_id", userId).order("position"),
  ) as CandidateRow[];
  return { capture: capture as CaptureInfo, candidates: new Map(rows.map((c) => [c.id, c])) };
}

const matchedIds = (sels: Selection[]) =>
  sels.flatMap((s) => s.senses.map((x) => x.matched_sense_id)).filter(Boolean) as string[];

/** 이미 있는 뜻과 맞춰 보고 한 번에 저장한다. repeated는 이 캡처에서 이미 저장해서 뺀 것 (splitRepeats) */
async function saveSelections(
  admin: SupabaseClient,
  capture: CaptureInfo,
  candidates: Map<string, CandidateRow>,
  picked: Selection[],
  opts: { markReviewed: boolean; discardOthers: boolean },
  ai: AiOptions,
): Promise<{ items: ConfirmSummaryItem[]; repeated: Selection[] }> {
  const userId = capture.user_id;
  const matches = must(
    await admin.rpc("find_owned_senses", {
      p_user_id: userId,
      p_lang: capture.lang,
      p_items: picked.map((s) => ({ text: formOf(s), readings: readingsOf(s, candidates) })),
    }),
  ) as OwnedMatch[];
  const alive = clearRemoved(picked, await liveSenses(admin, matchedIds(picked)));
  const byText = matchOwnedSenses(alive, matches, candidates);
  const newer = await addedSince(admin, capture, matches);
  const unseen = unseenMatches(byText, picked, matches, candidates, newer);
  const asked = ai.claude && unseen.length
    ? await askSameSense(ai.claude, unseen, { userId, captureId: capture.id, timeoutMs: WAITING_MS })
    : null;
  // 짝을 붙인 뒤 한 번 더 맞춰야 한 번에 저장하는 것끼리 같은 뜻을 두 번 재저장하지 않는다
  const matched = asked?.found.size ? matchOwnedSenses(withMatches(alive, asked.found), matches, candidates) : byText;
  const { rest, repeated } = await dropRepeats(admin, capture, matched);

  const cards = await loadCards(admin, userId, matchedIds(rest));
  // 검토를 기다리는 사이 설정에서 뺀 언어일 수 있다
  await ensureLearning(admin, userId, capture.lang);
  const result = must(
    await admin.rpc("confirm_with_tags", {
      p_user_id: userId,
      p_payload: buildPayload(capture, rest, candidates, cards, opts),
    }),
  ) as { items: ConfirmSummaryItem[] };

  // 새 뜻의 첫 AI 문제(c·e) — 저장 응답을 기다리게 하지 않음
  const newSenseIds = result.items.flatMap((it) => it.senses.filter((x) => x.outcome === "new").map((x) => x.sense_id));
  if (ai.claude && newSenseIds.length) ai.schedule(generateSentences(admin, userId, newSenseIds, ai.claude));
  // 답은 저장한 순서와 같다. 이름은 앱의 다른 화면처럼 기본형으로 (brushed off → brush off)
  const items = result.items.map((it, i) => ({ ...it, expression: formOf(rest[i]) }));
  return { items, repeated };
}

/** 내 목록에서 찾은 뜻 가운데, 이 글의 분석이 시작된 뒤에 저장한 것 */
async function addedSince(admin: SupabaseClient, capture: CaptureInfo, matches: OwnedMatch[]): Promise<Set<string>> {
  const ids = [...new Set(matches.flatMap((m) => m.owned.flatMap((e) => e.senses.map((s) => s.id))))];
  if (!ids.length || !capture.analysis_started_at) return new Set();
  const rows = must(
    await admin.from("senses").select("id").in("id", ids).gt("created_at", capture.analysis_started_at),
  ) as { id: string }[];
  return new Set(rows.map((r) => r.id));
}

async function dropRepeats(admin: SupabaseClient, capture: CaptureInfo, sels: Selection[]) {
  const typed = matchedIds(sels.filter((s) => !s.candidate_id));
  if (!typed.length) return { rest: sels, repeated: [] };
  const here = must(
    await admin.from("contexts").select("sense_id")
      .eq("user_id", capture.user_id).eq("capture_id", capture.id).in("sense_id", typed),
  ) as { sense_id: string }[];
  return splitRepeats(sels, new Set(here.map((c) => c.sense_id)));
}

async function loadCards(admin: SupabaseClient, userId: string, senseIds: string[]): Promise<CardsBySense> {
  if (!senseIds.length) return new Map();
  const cards = must(
    await admin.from("cards")
      .select(
        "id, sense_id, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, reps, lapses, state, last_review",
      )
      .eq("user_id", userId).in("sense_id", senseIds),
  ) as (CardRow & { id: string; sense_id: string })[];
  return new Map(cards.map((c) => [c.sense_id, c]));
}
