// 퀴즈 화면이 같이 쓰는 타입·작은 함수 — 푼 결과(Outcome), 세트 종류(Mode), 문제 화면 props
import { useEffect, useRef } from 'react';

import type { GradeResult, QuizItem } from '@/lib/quiz';

export type Outcome = {
  item: QuizItem;
  answer: string | null;
  rating?: 1 | 2 | 3 | 4;
  result: GradeResult | null; // 작문은 채점이 끝나면 채워짐
  pending?: Promise<GradeResult | null>;
};

export type Mode = 'today' | 'extra';

export type QProps = { item: QuizItem; reps: number; sessionId: string; onNext: (o: Outcome) => void };

export const since = (t: number) => Date.now() - t;

export const isCompose = (item: QuizItem) => item.type === 'compose_saved' || item.type === 'compose_ai';

/** 문제가 화면에 나온 시각 (latency_ms) */
export function useStartTime() {
  const ref = useRef(0);
  useEffect(() => {
    ref.current = Date.now();
  }, []);
  return ref;
}
