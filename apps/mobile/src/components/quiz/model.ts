// 퀴즈 화면이 같이 쓰는 타입·작은 함수 — 푼 결과(Outcome), 세트 종류(Mode), 문제 화면 props
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { newClientId } from '@/lib/id';
import type { GradeResult, QuizItem } from '@/lib/quiz';

export type Outcome = {
  item: QuizItem;
  answer: string | null;
  rating?: 1 | 2 | 3 | 4;
  result: GradeResult | null; // 작문은 채점이 끝나면 채워짐
  pending?: Promise<GradeResult | null>;
  /** 작문만: 같은 요청 번호로 다시 보낸다 (두 번 기록되지 않음) */
  resend?: () => Promise<GradeResult | null>;
};

export type Mode = 'today' | 'extra';

export type QProps = {
  item: QuizItem;
  reps: number;
  sessionId: string;
  /** 제목·진행 막대. Page 안에 넣어야 키보드가 가린 높이를 맞게 잰다 (밖에 두면 그 높이만큼 버튼이 가려짐) */
  top: ReactNode;
  onNext: (o?: Outcome) => void;
  /** 채점을 보냈거나 답을 냈으면 true. 그동안 '건너뛰기'를 막는다 (채점이 실패하면 false) */
  onLock: (locked: boolean) => void;
};

export const since = (t: number) => Date.now() - t;

export const isCompose = (item: QuizItem) => item.type === 'compose_saved' || item.type === 'compose_ai';

/** 채점하지 못한 작문 (AI 오류, 또는 연결이 끊겨 보내지 못함). 틀린 것이 아니다 */
export const isUngraded = (o: Outcome) => isCompose(o.item) && (o.result?.is_correct ?? null) === null;

/** 작문의 모범 답안 — 문제의 답. 채점이 와도 바뀌지 않는다 */
export const modelAnswer = (o: Pick<Outcome, 'item' | 'result'>) => o.item.model_answer || o.result?.correct_answer || null;

/** 내 문장을 AI가 고친 것. 고칠 것이 없으면 답을 그대로 보내므로 그때는 null */
export const correctedAnswer = (o: Pick<Outcome, 'item' | 'result' | 'answer'>) => {
  const fixed = o.result?.feedback?.corrected?.trim();
  return fixed && fixed !== o.answer?.trim() && fixed !== modelAnswer(o)?.trim() ? fixed : null;
};

/** 채점 요청 번호. 문제 화면은 칸마다 새로 만들어지므로 '다시'로 또 나온 카드는 새 번호가 된다 */
export const useRequestId = () => useState(newClientId)[0];

/** 문제가 화면에 나온 시각 (latency_ms) */
export function useStartTime() {
  const ref = useRef(0);
  useEffect(() => {
    ref.current = Date.now();
  }, []);
  return ref;
}
