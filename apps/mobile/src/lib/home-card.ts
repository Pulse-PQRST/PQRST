// 홈 '오늘의 퀴즈' 카드가 보여 줄 것. 글과 버튼을 한 상태에서 정한다
import type { TodayStatus } from './quiz';

export type QuizCard =
  | { kind: 'loading' }
  | { kind: 'failed' }
  /** 오늘 풀 문제가 남음 */
  | { kind: 'left'; quiz: TodayStatus }
  /** 이 언어에 저장한 표현이 하나도 없음 — 저장부터 안내 */
  | { kind: 'first' }
  /** 오늘 남은 문제가 없음. next는 버튼: 추가 학습 / 기본 덱. 저장부터 안내할지 아직 모르면 null (버튼을 못 누른다) */
  | { kind: 'finished'; quiz: TodayStatus; next: 'extra' | 'decks' | null };

/** failed: 불러오지 못한 것. savedCount: 이 언어의 최근 저장 수, 모르면 null */
export function quizCard(
  quiz: TodayStatus | null,
  failed: { quiz: boolean; recent: boolean },
  savedCount: number | null,
): QuizCard {
  if (!quiz) return { kind: failed.quiz ? 'failed' : 'loading' };
  if (quiz.remaining) return { kind: 'left', quiz };
  if (savedCount === 0) return { kind: 'first' };
  const waiting = savedCount === null && !failed.recent;
  return { kind: 'finished', quiz, next: quiz.extra ? 'extra' : waiting ? null : 'decks' };
}
