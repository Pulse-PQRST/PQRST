// F6 퀴즈 (Figma 6-1 ~ 6-5) — 세트를 받아 문제를 차례로 보여 주고, 끝나면 세션을 닫고 결과를 보여 준다
//   today: 하루 덱의 남은 문제(today_quiz) · extra: 추가 학습(extra_quiz, ?mode=extra)
//   streak은 오늘 목표를 채운 문제를 채점하는 순간 서버가 갱신한다 (중간에 나가도 이어짐)
//   플래시카드에서 '다시'(1)를 누르면 FSRS Again으로 기록하고, 같은 카드를 이번 세트 맨 뒤에 다시 붙여 오늘 한 번 더 본다
//   (횟수 제한 없음, 진행 막대 분모도 같이 늘어남). '어려움'·'쉬움'은 FSRS가 정한 날에 다시 나온다
//   문제·결과 화면은 src/components/quiz/
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, StyleSheet, View } from 'react-native';

import { Button, Center, ErrorText, ProgressBar, T, TopBar, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { useQuizOpen } from '@/lib/app-opened';
import { ask } from '@/lib/ask';
import { useScreenBack } from '@/lib/back';
import { errorMessage } from '@/lib/errors';
import { usePrefs } from '@/lib/prefs';
import { useProfile } from '@/lib/profile';
import { completeSession, fetchExtraQuiz, fetchReps, fetchTodayQuiz, localDate, type QuizItem, type SessionSummary, startSession, subscribeGraded } from '@/lib/quiz';
import { isStaleSession } from '@/lib/streak';
import { useReconnected } from '@/lib/use-connection';

import { QuestionView } from '@/components/quiz/Questions';
import { Result } from '@/components/quiz/Result';
import { requeue, type Slot, toSlots } from '@/components/quiz/queue';
import type { Outcome, Mode } from '@/components/quiz/model';

type Phase =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'error'; message: string }
  | { kind: 'running' }
  | { kind: 'finishing' }
  | { kind: 'done'; outcomes: Outcome[]; summary: SessionSummary | null; unsaved: boolean };

type Prepared =
  | { kind: 'ready'; mode: Mode; items: QuizItem[]; reps: Record<string, number>; sessionId: string }
  | { kind: 'empty' }
  | { kind: 'error'; message: string };

/** orExtra: 알림으로 왔을 때. 오늘 목표를 다 채웠으면 추가 학습을 연다 */
async function prepare(size: number, mode: Mode, orExtra = false): Promise<Prepared> {
  try {
    const items = await (mode === 'extra' ? fetchExtraQuiz(size) : fetchTodayQuiz(size));
    if (!items.length) return orExtra && mode === 'today' ? prepare(size, 'extra') : { kind: 'empty' };
    const [sessionId, reps] = await Promise.all([
      startSession(mode),
      fetchReps(items.map((i) => i.card_id)).catch(() => ({})),
    ]);
    return { kind: 'ready', mode, items, reps, sessionId };
  } catch (e) {
    return { kind: 'error', message: errorMessage(e) };
  }
}

export default function Quiz() {
  const c = useColors();
  const { prefs } = usePrefs();
  const { profile, refresh: refreshProfile } = useProfile();
  const params = useLocalSearchParams<{ mode?: string; from?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'extra' ? 'extra' : 'today');
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [queue, setQueue] = useState<Slot[]>([]);
  const [reps, setReps] = useState<Record<string, number>>({});
  const [index, setIndex] = useState(0);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const outcomes = useRef<Outcome[]>([]);
  const [locked, setLocked] = useState(false);
  /** 이미 넘어간 칸. 같은 문제에서 두 번 넘어가지 않게 */
  const passed = useRef(-1);
  const startedAt = useRef(new Date());

  const apply = useCallback((p: Prepared) => {
    if (p.kind !== 'ready') return setPhase(p);
    startedAt.current = new Date();
    setSessionId(p.sessionId);
    setMode(p.mode);
    setReps(p.reps);
    setQueue(toSlots(p.items));
    setPhase({ kind: 'running' });
  }, []);

  // 처음 한 번 (mode·출제량이 바뀌어도 진행 중인 세트를 다시 받지 않음 — 다음 세트는 again)
  const [initial] = useState(() => ({ size: prefs.quizSize, mode, orExtra: params.from === 'notification' }));
  useEffect(() => {
    prepare(initial.size, initial.mode, initial.orExtra).then(apply);
  }, [initial, apply]);

  const again = (next: Mode, orExtra = false) => {
    outcomes.current = [];
    passed.current = -1;
    setLocked(false);
    setIndex(0);
    setMode(next);
    setPhase({ kind: 'loading' });
    prepare(prefs.quizSize, next, orExtra).then(apply);
  };

  const broken = phase.kind === 'error';
  useReconnected(() => broken && again(mode));
  // 알림을 누르면: 끝난 화면에서는 오늘 덱을 새로 받는다. 저장하지 못한 결과는 그대로 둔다
  const over = phase.kind === 'empty' || phase.kind === 'error' || (phase.kind === 'done' && !phase.unsaved);
  useQuizOpen(() => {
    if (over) again('today', true);
  });

  // 퀴즈를 켜 둔 채 이틀 넘게 지나 돌아오면 남은 문제는 오늘 기록으로 잇는다. 어제 것은 어제 기록으로 둔다
  const solving = phase.kind === 'running';
  useEffect(() => {
    if (!solving) return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' || !isStaleSession(startedAt.current)) return;
      const before = startedAt.current;
      startedAt.current = new Date();
      startSession(mode)
        .then(setSessionId)
        .catch(() => (startedAt.current = before)); // 다음에 돌아올 때 다시
    });
    return () => sub.remove();
  }, [solving, mode]);

  // 목표는 채점하는 순간 채워진다. 마지막 문제를 풀고 바로 앱을 내려도 오늘 알림이 취소되게 프로필을 새로 부른다
  const mayMeet = profile.last_study_date !== localDate() && (mode === 'extra' || index + 1 >= queue.length);
  useEffect(() => {
    if (mayMeet) return subscribeGraded(refreshProfile);
  }, [mayMeet, refreshProfile]);

  // 작문 채점이 다 끝난 뒤 세션을 닫는다 (review_logs가 있어야 집계됨)
  //   닫지 못해도 푼 결과는 보여 준다. 결과 화면의 '다시 저장'이 다시 부른다
  const finish = async () => {
    await Promise.allSettled(outcomes.current.map((o) => o.pending));
    // 보내지 못한 작문은 한 번 더 보낸다. 같은 요청 번호라 두 번 기록되지 않는다
    await Promise.allSettled(outcomes.current.map((o) => o.resend && !o.result && o.resend()));
    let summary: SessionSummary | null = null;
    let unsaved = false;
    try {
      summary = sessionId ? await completeSession(sessionId) : null;
      refreshProfile(); // streak·마지막 학습일 → 알림 다시 예약 (오늘 목표를 채웠으면 남은 알림 취소)
    } catch (e) {
      console.warn('complete session', errorMessage(e));
      unsaved = true;
    }
    setPhase({ kind: 'done', outcomes: [...outcomes.current], summary, unsaved });
  };

  const next = async (outcome?: Outcome) => {
    if (index <= passed.current) return;
    passed.current = index;
    setLocked(false);
    if (outcome) outcomes.current.push(outcome);
    // 플래시카드 '다시'(1) → 같은 카드를 세트 맨 뒤에 한 번 더. 빈칸·작문은 그대로
    const q = requeue(queue, outcome);
    if (q !== queue && outcome) {
      setQueue(q);
      // 방금 채점으로 cards.reps가 1 늘었으니 다시 볼 때 'n회째 학습'도 맞춘다
      const id = outcome.item.card_id;
      setReps((r) => ({ ...r, [id]: (r[id] ?? 0) + 1 }));
    }
    if (index + 1 < q.length) return setIndex(index + 1);
    setPhase({ kind: 'finishing' });
    await finish();
  };

  const running = phase.kind === 'running' && queue[index] && sessionId;
  // 중간에 나가면 확인. 푼 문제는 이미 채점·저장됨, 세션은 완료로 치지 않음(H4 정의)
  const leave = async () => {
    if (running && outcomes.current.length > 0) {
      const ok = await ask(t.quiz.leave.title, t.quiz.leave.message, t.quiz.leave.confirm, { cancel: t.quiz.leave.cancel });
      if (!ok) return;
    }
    // 여기까지 푼 것으로 목표를 채웠을 수 있다. 채점 중인 작문까지 끝나면 연속학습과 알림을 맞춘다
    if (outcomes.current.length) Promise.allSettled(outcomes.current.map((o) => o.pending)).then(refreshProfile);
    router.back();
  };
  // Android 뒤로 버튼도 같은 확인 (안 그러면 "그만할까요?" 없이 나감)
  useScreenBack(() => {
    leave();
    return true;
  });
  const top = (
    <TopBar
      title={mode === 'extra' ? t.quiz.extraTitle : t.quiz.title}
      onBack={leave}
      right={running ? { label: t.quiz.skip, onPress: () => next(), disabled: locked } : undefined}
    />
  );

  if (phase.kind === 'done')
    return (
      <Result outcomes={phase.outcomes} summary={phase.summary} onSaveAgain={phase.unsaved ? finish : undefined} mode={mode} top={top} onAgain={again} />
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {!running && top}
      {running ? (
        <QuestionView
          key={queue[index].key}
          item={queue[index].item}
          reps={reps[queue[index].item.card_id] ?? 0}
          sessionId={sessionId!}
          onNext={next}
          onLock={setLocked}
          top={
            <>
              {top}
              <View style={styles.progress}>
                <ProgressBar value={(index + 1) / queue.length} />
                <T v="meta" style={{ fontVariant: ['tabular-nums'] }}>
                  {index + 1} / {queue.length}
                </T>
              </View>
            </>
          }
        />
      ) : (
        <Center>
          {(phase.kind === 'loading' || phase.kind === 'finishing') && <ActivityIndicator />}
          {phase.kind === 'finishing' && <T v="sub">{t.quiz.finishing}</T>}
          {phase.kind === 'error' && (
            <>
              <ErrorText>{phase.message}</ErrorText>
              <Button title={t.common.retry} kind="secondary" onPress={() => again(mode)} />
            </>
          )}
          {phase.kind === 'empty' &&
            (mode === 'extra' ? (
              <>
                <T v="heading">{t.quiz.empty.extraTitle}</T>
                <T v="sub" style={{ textAlign: 'center' }}>{t.quiz.empty.extraSub}</T>
              </>
            ) : (
              <>
                <T v="heading">{t.quiz.empty.title}</T>
                <T v="sub" style={{ textAlign: 'center' }}>{t.quiz.empty.sub}</T>
              </>
            ))}
          {phase.kind === 'empty' && (
            <View style={styles.emptyButtons}>
              {mode === 'today' && <Button title={t.quiz.result.extra} onPress={() => again('extra')} />}
              <Button title={t.quiz.result.home} kind={mode === 'today' ? 'secondary' : 'primary'} onPress={() => router.back()} />
            </View>
          )}
        </Center>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyButtons: { alignSelf: 'stretch', gap: 8, marginTop: 16 },
  progress: { paddingHorizontal: 20, paddingTop: 16, gap: 8 },
});
