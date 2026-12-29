// 퀴즈 한 세트의 진행 — 받아 오기 → 문제 넘기기 → 세션 닫기. 화면은 app/quiz.tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useQuizOpen } from '@/lib/app-opened';
import { localDate } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { setSolving } from '@/lib/notifications';
import { useProfile } from '@/lib/profile';
import { completeSession, fetchExtraQuiz, fetchReps, fetchTodayQuiz, type SessionSummary, startSession, subscribeGraded } from '@/lib/quiz';
import { isStaleSession, studiedOn } from '@/lib/streak';
import { firstGoal, laterDay } from '@/lib/streak-reward';
import { useReconnected } from '@/lib/use-connection';

import type { Mode, Outcome } from './model';
import { advance, isLast, newSet, type QuizSet } from './queue';

type Phase =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'error'; message: string }
  | { kind: 'running'; set: QuizSet }
  | { kind: 'finishing' }
  /** firstGoal: 이 세트로 오늘 목표를 처음 채웠다. saveAgain: 세션을 닫지 못했을 때만. 다시 닫아 본다 */
  | { kind: 'done'; outcomes: Outcome[]; summary: SessionSummary | null; firstGoal: boolean; saveAgain?: () => Promise<void> };

type Prepared =
  | { kind: 'running'; mode: Mode; set: QuizSet }
  | { kind: 'empty'; mode: Mode }
  | { kind: 'error'; message: string };

/** orExtra: 알림으로 왔을 때. 오늘 목표를 다 채웠으면 추가 학습을 연다 */
async function prepare(size: number, mode: Mode, orExtra = false): Promise<Prepared> {
  try {
    const items = await (mode === 'extra' ? fetchExtraQuiz(size) : fetchTodayQuiz(size));
    if (!items.length) return orExtra && mode === 'today' ? prepare(size, 'extra') : { kind: 'empty', mode };
    const [sessionId, reps] = await Promise.all([
      startSession(mode),
      fetchReps(items.map((i) => i.card_id)).catch(() => ({})),
    ]);
    return { kind: 'running', mode, set: newSet(sessionId, items, reps) };
  } catch (e) {
    return { kind: 'error', message: errorMessage(e) };
  }
}

export function useQuizSet(first: { mode: Mode; orExtra: boolean }) {
  const { profile, refresh: refreshProfile } = useProfile();
  const [mode, setMode] = useState<Mode>(first.mode);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  /** 채점을 보내는 중이거나 답을 낸 문제. '건너뛰기'를 막는다 */
  const [locked, setLocked] = useState(false);
  const outcomes = useRef<Outcome[]>([]);
  /** 이미 넘어간 칸. 같은 문제에서 두 번 넘어가지 않게 */
  const passed = useRef(-1);
  const startedAt = useRef(new Date());
  /** 세트를 시작할 때 알던 마지막 학습일. 이 세트로 처음 목표를 채웠는지 본다 */
  const metBefore = useRef(profile.last_study_date);
  /** 앞 세트로 목표를 채운 날. 프로필을 다시 받기 전에 다음 세트를 시작할 수 있다 */
  const metDay = useRef<string | null>(null);
  /** 마지막에 부른 것. 실패하면 그대로 다시 부른다 */
  const asked = useRef(first);
  const set = phase.kind === 'running' ? phase.set : null;

  const apply = useCallback((p: Prepared) => {
    if (p.kind === 'error') return setPhase(p);
    setMode(p.mode); // 오늘 것이 비어 추가 학습으로 넘어갔을 수 있다
    if (p.kind === 'empty') return setPhase(p);
    startedAt.current = new Date();
    setPhase({ kind: 'running', set: p.set });
  }, []);

  // 처음 한 번 (mode·출제량이 바뀌어도 진행 중인 세트를 다시 받지 않음 — 다음 세트는 again)
  const [initial] = useState(() => ({ size: profile.quiz_size, ...first }));
  useEffect(() => {
    prepare(initial.size, initial.mode, initial.orExtra).then(apply);
  }, [initial, apply]);

  const again = (next: Mode, orExtra = false) => {
    asked.current = { mode: next, orExtra };
    metBefore.current = laterDay(profile.last_study_date, metDay.current);
    outcomes.current = [];
    passed.current = -1;
    setLocked(false);
    setMode(next);
    setPhase({ kind: 'loading' });
    prepare(profile.quiz_size, next, orExtra).then(apply);
  };

  const retry = () => again(asked.current.mode, asked.current.orExtra);
  useReconnected(() => phase.kind === 'error' && retry());
  // 알림을 누르면: 끝난 화면에서는 오늘 덱을 새로 받는다. 저장하지 못한 결과는 그대로 둔다
  const over = phase.kind === 'empty' || phase.kind === 'error' || (phase.kind === 'done' && !phase.saveAgain);
  useQuizOpen(() => {
    if (over) again('today', true);
  });

  // 퀴즈를 켜 둔 채 이틀 넘게 지나 돌아오면 남은 문제는 오늘 기록으로 잇는다. 어제 것은 어제 기록으로 둔다
  const solving = !!set;
  useEffect(() => {
    setSolving(solving);
    return () => setSolving(false);
  }, [solving]);
  useEffect(() => {
    if (!solving) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' || !isStaleSession(startedAt.current)) return;
      const before = startedAt.current;
      startedAt.current = new Date();
      startSession(mode)
        .then((sessionId) => setPhase((p) => (p.kind === 'running' ? { ...p, set: { ...p.set, sessionId } } : p)))
        .catch(() => (startedAt.current = before)); // 다음에 돌아올 때 다시
    });
    return () => sub.remove();
  }, [solving, mode]);

  // 목표는 채점하는 순간 채워진다. 마지막 문제를 풀고 바로 앱을 내려도 오늘 알림이 취소되게 프로필을 새로 부른다
  const mayMeet = !studiedOn(profile.last_study_date, localDate()) && (mode === 'extra' || !set || isLast(set));
  useEffect(() => {
    if (mayMeet) return subscribeGraded(refreshProfile);
  }, [mayMeet, refreshProfile]);

  // 작문 채점이 다 끝난 뒤 세션을 닫는다 (review_logs가 있어야 집계됨)
  //   닫지 못해도 푼 결과는 보여 준다. 결과 화면의 '다시 저장'이 다시 부른다
  const finish = async (sessionId: string) => {
    await Promise.allSettled(outcomes.current.map((o) => o.pending));
    // 보내지 못한 작문은 한 번 더 보낸다. 같은 요청 번호라 두 번 기록되지 않는다
    await Promise.allSettled(outcomes.current.map((o) => o.resend && !o.result && o.resend()));
    let summary: SessionSummary | null = null;
    let saveAgain: (() => Promise<void>) | undefined;
    try {
      summary = await completeSession(sessionId);
      if (summary.goal_met) metDay.current = laterDay(metDay.current, localDate(startedAt.current));
      refreshProfile(); // streak·마지막 학습일 → 알림 다시 예약 (오늘 목표를 채웠으면 남은 알림 취소)
    } catch (e) {
      console.warn('complete session', errorMessage(e));
      saveAgain = () => finish(sessionId);
    }
    // 다시 보낸 작문의 결과는 같은 객체 안에 채워진다. 새 객체로 넘겨야 결과 화면이 피드백을 다시 그린다
    setPhase({
      kind: 'done',
      outcomes: outcomes.current.map((o) => ({ ...o })),
      summary,
      firstGoal: firstGoal(summary?.goal_met, metBefore.current, startedAt.current),
      saveAgain,
    });
  };

  /** outcome이 없으면 건너뛰기 */
  const next = async (outcome?: Outcome) => {
    if (!set || set.index <= passed.current) return;
    passed.current = set.index;
    setLocked(false);
    if (outcome) outcomes.current.push(outcome);
    if (advance(set, outcome)) {
      return setPhase((p) => (p.kind === 'running' ? { ...p, set: advance(p.set, outcome) ?? p.set } : p));
    }
    setPhase({ kind: 'finishing' });
    await finish(set.sessionId);
  };

  return {
    phase,
    mode,
    locked,
    setLocked,
    next,
    again,
    retry,
    hasAnswers: () => outcomes.current.length > 0,
    /** 끝내지 않고 나갈 때. 여기까지 푼 것으로 목표를 채웠을 수 있어, 채점 중인 작문까지 끝나면 연속학습과 알림을 맞춘다 */
    abandon: () => {
      if (outcomes.current.length) Promise.allSettled(outcomes.current.map((o) => o.pending)).then(refreshProfile);
    },
  };
}
