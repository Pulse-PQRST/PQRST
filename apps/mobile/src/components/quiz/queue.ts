// 세트 진행 순서 — 플래시카드 '다시'(1)는 같은 카드를 세트 맨 뒤에 다시 붙이고, 결과 화면은 문제마다 첫 결과만 쓴다
//   react를 안 불러서 node 테스트로 바로 돌린다 (queue.test.ts)
import type { QuizItem } from '@/lib/quiz';

import type { Outcome } from './model';

// 세트 안의 한 칸. 다시 붙인 카드는 quiz_item_id가 같아서 화면 key를 따로 둔다 (안 그러면 뒤집힌 채로 이어짐)
export type Slot = { item: QuizItem; key: string };

export const toSlots = (items: QuizItem[]): Slot[] => items.map((item) => ({ item, key: item.quiz_item_id }));

/** 플래시카드 '다시'면 맨 뒤에 한 칸 더 붙인 새 배열, 아니면 그대로. 빈칸·작문은 다시 붙이지 않음. 횟수 제한 없음 */
export function requeue(queue: Slot[], outcome?: Outcome): Slot[] {
  if (outcome?.rating !== 1 || outcome.item.type !== 'flashcard') return queue;
  const { item } = outcome;
  return [...queue, { item, key: `${item.quiz_item_id}#${queue.length}` }];
}

/** 문제(quiz_item_id)마다 첫 결과만. 다시 붙은 카드는 첫 결과가 '다시'라 틀린 문제에 남는다 */
export const firstAttempts = (outcomes: Outcome[]): Outcome[] =>
  outcomes.filter((o, i) => outcomes.findIndex((x) => x.item.quiz_item_id === o.item.quiz_item_id) === i);
