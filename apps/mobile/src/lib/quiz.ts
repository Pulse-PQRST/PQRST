// 오늘의 퀴즈 (F6) — today_quiz RPC → 문제마다 /grade → complete_quiz_session RPC
import type { Grammar } from './lang';
import { supabase } from './supabase';

export type QuizType = 'flashcard' | 'cloze_saved' | 'cloze_ai' | 'compose_saved' | 'compose_ai';

export interface QuizItem {
  quiz_item_id: string;
  card_id: string;
  sense_id: string;
  type: QuizType;
  prompt: {
    front?: string;
    back?: string;
    hint?: string | null;
    sentence?: string;
    translation?: string;
    instruction?: string;
    context?: string;
    reading?: string;
    /** 플래시카드 앞면 예문 — 저장 뒤 백그라운드에서 붙음 (#28, questions [F6] 추천안 ②) */
    example?: string;
    example_translation?: string;
  };
  model_answer: string | null;
  expression: string;
  meaning: string;
  grammar?: Grammar | null;
  article: string | null;
  reading?: string | null;
  tip?: string | null;
  context: string | null;
  context_translation?: string | null;
  card_state: number;
}

export interface GradeResult {
  is_correct: boolean | null;
  rating: number;
  judged_by: string;
  correct_answer: string | null;
  spelling_note: string | null;
  feedback: { text: string; corrected?: string } | null;
  next_due: string;
}

export const QUIZ_LIMIT = 20;

export async function fetchTodayQuiz(limit = QUIZ_LIMIT): Promise<QuizItem[]> {
  const { data, error } = await supabase.rpc('today_quiz', { p_limit: limit });
  if (error) throw error;
  return (data ?? []) as QuizItem[];
}

export async function countDueToday(): Promise<number> {
  return (await fetchTodayQuiz(50)).length;
}

/** 기기 기준 오늘 날짜 (streak는 사용자 날짜로, schema.md quiz_sessions.local_date) */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export async function startSession(): Promise<string> {
  const { data, error } = await supabase
    .from('quiz_sessions')
    .insert({ local_date: localDate() })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function grade(input: {
  item: QuizItem;
  sessionId: string;
  answer?: string;
  selfRating?: 1 | 2 | 3 | 4;
  latencyMs: number;
}): Promise<GradeResult> {
  const { data, error } = await supabase.functions.invoke('grade', {
    body: {
      quiz_item_id: input.item.quiz_item_id,
      card_id: input.item.card_id,
      session_id: input.sessionId,
      answer_text: input.answer ?? null,
      self_rating: input.selfRating ?? null,
      latency_ms: Math.round(input.latencyMs),
    },
  });
  if (error) throw error;
  return data as GradeResult;
}

export interface SessionSummary {
  seen_count: number;
  composed_count: number;
  correct_count: number;
  streak_days: number;
  /** 적응형 레벨 평가 결과 (v3 complete_quiz_session → evaluate_level). 바뀌었으면 홈에서 토스트 (level-notice.ts) */
  level?: { changed: boolean; reason?: string; from?: string; to?: string };
}

export async function completeSession(sessionId: string): Promise<SessionSummary> {
  const { data, error } = await supabase.rpc('complete_quiz_session', { p_session_id: sessionId });
  if (error) throw error;
  return data as SessionSummary;
}

/** 'n회째 학습' — today_quiz에 reps가 없어서 카드에서 따로 (6-1) */
export async function fetchReps(cardIds: string[]): Promise<Record<string, number>> {
  if (!cardIds.length) return {};
  const { data, error } = await supabase.from('cards').select('id, reps').in('id', cardIds);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r) => [r.id as string, r.reps as number]));
}

/** 6-5 '오늘 본 표현'에서 표현 상세로 가려고 — 뜻 id → 표현 id (quiz 항목엔 표현 id가 없음) */
export async function expressionIdsBySense(senseIds: string[]): Promise<Record<string, string>> {
  if (!senseIds.length) return {};
  const { data, error } = await supabase.from('senses').select('id, expression_id').in('id', senseIds);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r) => [r.id as string, r.expression_id as string]));
}
