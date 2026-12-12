// FSRS — ts-fsrs 5 (cards 테이블 칸이 ts-fsrs 5의 Card와 1:1, schema.md §2 cards)
// ts-fsrs 6(FSRS-7)은 stabilityFast 칸이 더 필요해서 v5에 고정 (docs/questions.md)
import { type Card, createEmptyCard, fsrs, generatorParameters, Rating, type ReviewLog } from "ts-fsrs";

export { Rating };
export type Grade = Rating.Again | Rating.Hard | Rating.Good | Rating.Easy;

const scheduler = fsrs(generatorParameters({ enable_fuzz: false, enable_short_term: true }));

/** cards 테이블 행 (DB에서 읽은 그대로) */
export interface CardRow {
  id?: string;
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review: string | null;
}

export type CardUpdate = Omit<CardRow, "id">;

function toCard(row: CardRow): Card {
  return {
    due: new Date(row.due),
    stability: row.stability,
    difficulty: row.difficulty,
    elapsed_days: row.elapsed_days,
    scheduled_days: row.scheduled_days,
    learning_steps: row.learning_steps,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state,
    last_review: row.last_review ? new Date(row.last_review) : undefined,
  } as Card;
}

function toRow(card: Card): CardUpdate {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.toISOString() : null,
  };
}

/** 한 번 평가 → 새 카드 상태 + review_logs.fsrs_log에 넣을 기록 */
export function review(
  row: CardRow,
  grade: Grade,
  now = new Date(),
): { card: CardUpdate; log: Record<string, unknown> } {
  const result = scheduler.next(toCard(row), now, grade);
  const log: ReviewLog = result.log;
  return {
    card: toRow(result.card),
    log: {
      ...log,
      due: log.due.toISOString(),
      review: log.review.toISOString(),
      // 되돌리기용 이전 상태
      before: { ...row, id: undefined },
    },
  };
}

/** createEmptyCard와 DB 기본값이 같은지 테스트에서 확인 */
export function emptyCardRow(now = new Date()): CardUpdate {
  return toRow(createEmptyCard(now));
}
