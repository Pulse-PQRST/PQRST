// 오늘의 퀴즈 (F6) — today_quiz RPC → 문제마다 /grade → complete_quiz_session RPC
import { t } from '@/i18n';

import type { FuriganaPart } from './cloze';
import { localDate } from './dates';
import type { Grammar } from './grammar';
import { supabase } from './supabase';
import { UserError } from './user-error';

export type QuizType = 'flashcard' | 'cloze_saved' | 'cloze_ai' | 'compose_saved' | 'compose_ai';

export interface QuizItem {
  quiz_item_id: string;
  card_id: string;
  sense_id: string;
  type: QuizType;
  prompt: {
    front?: string;
    /** back·hint에는 문제를 만들 때의 뜻이 들어 있다. 뜻을 고쳤을 수 있으니 화면에는 meaning을 쓴다 */
    back?: string;
    hint?: string | null;
    sentence?: string;
    translation?: string;
    /** 번역에서 정답에 해당하는 자리 [시작, 끝) — 굵게 보여 준다. 문장을 만들 때 서버가 붙임 (lib/marks.ts) */
    translation_marks?: [number, number][];
    /** 일본어 빈칸 문장·플래시카드 예문의 요미가나 — 문장을 만들 때 서버가 붙임 (lib/furigana.ts) */
    furigana?: FuriganaPart[];
    instruction?: string;
    context?: string;
    reading?: string;
    /** 플래시카드 앞면 예문 — 저장 뒤 백그라운드에서 붙음 */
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
  /** 플래시카드 예문에 나온 형태 (寝る → 寝ます). 서버가 모르면 null */
  form?: string | null;
  card_state: number;
}

export interface GradeResult {
  /** 플래시카드와 AI가 채점하지 못한 작문은 null */
  is_correct: boolean | null;
  rating: number;
  judged_by: string;
  correct_answer: string | null;
  spelling_note: string | null;
  feedback: { text: string; corrected?: string } | null;
  next_due: string;
  /** 이미 채점된 요청이면 그때 낸 답 ('모르겠어요'는 ''). 옛 서버는 보내지 않는다 */
  graded_answer?: string;
}

export const QUIZ_LIMIT = 20;

/** 하루 덱이 없는 옛 서버의 응답 (모르는 함수·칸) */
const isOldServer = (e: { code?: string }) => e.code === 'PGRST202' || e.code === 'PGRST204';

async function fetchQuiz(name: 'today_quiz' | 'extra_quiz', limit: number): Promise<QuizItem[]> {
  let r = await supabase.rpc(name, { p_limit: limit, p_date: localDate() });
  if (r.error && isOldServer(r.error)) r = await supabase.rpc(name, { p_limit: limit });
  if (r.error) throw r.error;
  return (r.data ?? []) as QuizItem[];
}

/** 하루 덱: 오늘 남은 문제만 (오늘 끝낸 카드는 빠진다) */
export const fetchTodayQuiz = (limit = QUIZ_LIMIT) => fetchQuiz('today_quiz', limit);

/** 추가 학습하기: 오늘 틀린 카드 → 밀린 카드 → 기한 전 카드 + 새 카드 조금 */
export const fetchExtraQuiz = (limit = QUIZ_LIMIT) => fetchQuiz('extra_quiz', limit);

/** 오늘 상태 (today_status RPC). 홈·결과·알림이 같은 값을 쓴다 */
export interface TodayStatus {
  /** 오늘 남은 문제 = min(목표 - 끝낸 카드, 풀 카드). fresh는 그중 새 카드 */
  remaining: number;
  fresh: number;
  /** 오늘 끝낸 카드 */
  done: number;
  /** 목표를 채웠는지. 옛 서버면 모른다(null) */
  goal_met: boolean | null;
  /** 남은 문제에 못 넣은 것까지 합친, 기한이 된 카드 */
  overdue: number;
  /** 추가 학습으로 풀 카드가 있는지 */
  extra: boolean;
}

export async function fetchTodayStatus(quizSize = QUIZ_LIMIT): Promise<TodayStatus> {
  const { data, error } = await supabase.rpc('today_status', { p_date: localDate() });
  if (!error && data) return data as TodayStatus;
  if (error && !isOldServer(error)) throw error;
  // 옛 서버: 전처럼 오늘 문제를 받아서 센다
  const items = await fetchTodayQuiz(quizSize);
  return {
    remaining: items.length,
    fresh: items.filter((i) => i.card_state === 0).length,
    done: 0,
    goal_met: null,
    overdue: items.length,
    extra: true,
  };
}

/** 빈칸 문제 아래 보조 글 — 문장 번역. 새 문제는 prompt.translation, 옛 저장 문맥 문제는 그 문맥의 번역 */
export function clozeTranslation(item: QuizItem): string | null {
  if (item.prompt.translation) return item.prompt.translation;
  if (item.type !== 'cloze_saved' || !item.context || !item.context_translation || !item.prompt.sentence) return null;
  const filled = item.model_answer ? item.prompt.sentence.replace('___', item.model_answer) : null;
  return filled && filled === item.context ? item.context_translation : null;
}

/** 작문 문제에 보일 저장한 문장의 번역. 원문은 모범 답안이라 제출하기 전에는 보이지 않는다. 다른 문장의 번역이면 null */
export function composeTranslation(item: QuizItem): string | null {
  return item.prompt.context && item.prompt.context === item.context ? item.context_translation || null : null;
}

/** mode: 추가 학습에서 '오늘 다시'만 누른 카드는 하루 덱에 넣지 않으려고 서버에 남긴다 */
export async function startSession(mode: 'today' | 'extra'): Promise<string> {
  const insert = (row: object) => supabase.from('quiz_sessions').insert(row).select('id').single();
  let r = await insert({ local_date: localDate(), mode });
  if (r.error && isOldServer(r.error)) r = await insert({ local_date: localDate() });
  if (r.error) throw r.error;
  return r.data!.id as string;
}

export async function grade(input: {
  item: QuizItem;
  sessionId: string;
  answer?: string;
  selfRating?: 1 | 2 | 3 | 4;
  /** 작문에서 힌트(써야 할 표현)를 열어 봤는지. 맞혀도 '어려움'으로 기록된다 */
  hintUsed?: boolean;
  /** 문제를 낼 때마다 하나 (model.ts useRequestId). 응답을 못 받고 다시 보내도 복습이 한 번만 기록된다 */
  requestId: string;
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
      hint_used: input.hintUsed ?? false,
      request_id: input.requestId,
    },
  });
  // 푸는 사이 다른 기기에서 지운 표현
  if ((error as { context?: Response } | null)?.context?.status === 404) throw new UserError(t.quiz.removed);
  if (error) throw error;
  gradedListeners.forEach((l) => l());
  return data as GradeResult;
}

const gradedListeners = new Set<() => void>();
/** 채점이 하나 끝날 때마다. 목표는 채점하는 순간 채워진다 (퀴즈에서 나간 뒤 끝난 작문도) */
export function subscribeGraded(listener: () => void): () => void {
  gradedListeners.add(listener);
  return () => {
    gradedListeners.delete(listener);
  };
}

export interface SessionSummary {
  seen_count: number;
  composed_count: number;
  correct_count: number;
  streak_days: number;
  /** 오늘 모든 세션에서 끝낸 카드 수, 오늘 목표(하루 문제 개수), 달성 여부. 달성해야 streak이 이어진다 */
  solved_today?: number;
  goal?: number;
  goal_met?: boolean;
  /** 오늘 남은 문제 (TodayStatus.remaining과 같은 값) */
  remaining?: number;
  /** 적응형 레벨 평가 결과 (complete_quiz_session → evaluate_level). 바뀌었으면 홈에서 토스트 (level-notice.ts) */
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

/** 6-5 '이번에 본 표현'에서 표현 상세로 가려고 — 뜻 id → 표현 id (quiz 항목엔 표현 id가 없음) */
export async function expressionIdsBySense(senseIds: string[]): Promise<Record<string, string>> {
  if (!senseIds.length) return {};
  const { data, error } = await supabase.from('senses').select('id, expression_id').in('id', senseIds);
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r) => [r.id as string, r.expression_id as string]));
}
