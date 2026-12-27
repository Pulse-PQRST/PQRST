// 세트 진행 순서 — 플래시카드 '다시'(1)는 같은 카드를 세트 맨 뒤에 다시 붙이고, 결과 화면은 문제마다 첫 결과만 쓴다
//   react를 안 불러서 node 테스트로 바로 돌린다 (queue.test.ts)
import type { QuizItem } from '@/lib/quiz';

import type { Outcome } from './model';

// 세트 안의 한 칸. 다시 붙인 카드는 quiz_item_id가 같아서 화면 key를 따로 둔다 (안 그러면 뒤집힌 채로 이어짐)
export type Slot = { item: QuizItem; key: string };

const toSlots = (items: QuizItem[]): Slot[] => items.map((item) => ({ item, key: item.quiz_item_id }));

/** 플래시카드 '다시'면 맨 뒤에 한 칸 더 붙인 새 배열, 아니면 그대로. 빈칸·작문은 다시 붙이지 않음. 횟수 제한 없음 */
function requeue(queue: Slot[], outcome?: Outcome): Slot[] {
  if (outcome?.rating !== 1 || outcome.item.type !== 'flashcard') return queue;
  const { item } = outcome;
  return [...queue, { item, key: `${item.quiz_item_id}#${queue.length}` }];
}

/** 풀고 있는 세트. 바꾸지 않고 새로 만든다 */
export interface QuizSet {
  sessionId: string;
  queue: Slot[];
  /** 지금 문제의 자리 */
  index: number;
  /** 카드마다 지금까지 학습한 횟수 */
  reps: Record<string, number>;
}

export const newSet = (sessionId: string, items: QuizItem[], reps: Record<string, number>): QuizSet => ({
  sessionId,
  queue: toSlots(items),
  index: 0,
  reps,
});

export const isLast = (set: QuizSet) => set.index + 1 >= set.queue.length;

/** 지금 문제를 넘긴 다음의 세트. 마지막 문제였으면 null. outcome이 없으면 건너뛴 것 */
export function advance(set: QuizSet, outcome?: Outcome): QuizSet | null {
  const queue = requeue(set.queue, outcome);
  let { reps } = set;
  if (outcome && queue !== set.queue) {
    // 방금 채점으로 cards.reps가 1 늘었으니 다시 볼 때 'n회째 학습'도 맞춘다
    const id = outcome.item.card_id;
    reps = { ...reps, [id]: (reps[id] ?? 0) + 1 };
  }
  const next = { ...set, queue, reps, index: set.index + 1 };
  return next.index < queue.length ? next : null;
}

/** 문제(quiz_item_id)마다 첫 결과만. 다시 붙은 카드는 첫 결과가 '다시'라 틀린 문제에 남는다 */
export const firstAttempts = (outcomes: Outcome[]): Outcome[] =>
  outcomes.filter((o, i) => outcomes.findIndex((x) => x.item.quiz_item_id === o.item.quiz_item_id) === i);
