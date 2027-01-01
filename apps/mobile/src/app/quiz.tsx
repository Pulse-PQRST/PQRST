// F6 퀴즈 (Figma 6-1 ~ 6-5) — 세트를 받아 문제를 차례로 보여 주고, 끝나면 세션을 닫고 결과를 보여 준다
//   today: 하루 덱의 남은 문제(today_quiz) · extra: 추가 학습(extra_quiz, ?mode=extra)
//   streak은 오늘 목표를 채운 문제를 채점하는 순간 서버가 갱신한다 (중간에 나가도 이어짐)
//   플래시카드에서 '다시'(1)를 누르면 FSRS Again으로 기록하고, 같은 카드를 이번 세트 맨 뒤에 다시 붙여 오늘 한 번 더 본다
//   (횟수 제한 없음. 진행 숫자는 카드가 뒤로 간 것처럼 그대로 둔다). '어려움'·'쉬움'은 FSRS가 정한 날에 다시 나온다
//   세트의 진행은 src/components/quiz/use-quiz-set.ts, 문제·결과 화면도 src/components/quiz/
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { QuestionView } from '@/components/quiz/Questions';
import { progress } from '@/components/quiz/queue';
import { Result } from '@/components/quiz/Result';
import { useQuizSet } from '@/components/quiz/use-quiz-set';
import { Button, Center, ErrorText, ProgressBar, T, TopBar, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { ask } from '@/lib/ask';
import { useScreenBack } from '@/lib/back';
import { useSettled } from '@/lib/use-settled';

export default function Quiz() {
  const c = useColors();
  const params = useLocalSearchParams<{ mode?: string; from?: string }>();
  const { phase, mode, locked, setLocked, next, again, retry, hasAnswers, abandon } = useQuizSet({
    mode: params.mode === 'extra' ? 'extra' : 'today',
    orExtra: params.from === 'notification',
  });
  const set = phase.kind === 'running' ? phase.set : null;
  const slot = set?.queue[set.index];
  const { at, total } = set ? progress(set) : { at: 0, total: 1 };
  const settled = useSettled(slot?.key); // '건너뛰기'를 두 번 눌러도 한 문제만

  // 중간에 나가면 확인. 푼 문제는 이미 채점·저장됨, 세션은 완료로 치지 않음(H4 정의)
  const leave = async () => {
    if (set && hasAnswers()) {
      const ok = await ask(t.quiz.leave.title, t.quiz.leave.message, t.quiz.leave.confirm, { cancel: t.quiz.leave.cancel });
      if (!ok) return;
    }
    abandon();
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
      // 답을 낸 뒤에는 숨긴다. 흐리게만 두면 눌러도 되는 것처럼 보인다
      right={set && !locked ? { label: t.quiz.skip, onPress: () => settled() && next() } : undefined}
    />
  );

  if (phase.kind === 'done')
    return (
      <Result
        outcomes={phase.outcomes}
        summary={phase.summary}
        firstGoal={phase.firstGoal}
        onSaveAgain={phase.saveAgain}
        mode={mode}
        top={top}
        onAgain={again}
      />
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {!set && top}
      {set && slot ? (
        <QuestionView
          key={slot.key}
          item={slot.item}
          reps={set.reps[slot.item.card_id] ?? 0}
          sessionId={set.sessionId}
          onNext={next}
          onLock={setLocked}
          top={
            <>
              {top}
              <View style={styles.progress}>
                <ProgressBar value={at / total} />
                <T v="meta" maxFontSizeMultiplier={1.5} style={{ fontVariant: ['tabular-nums'] }}>
                  {at} / {total}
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
              <Button title={t.common.retry} kind="secondary" onPress={retry} />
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
  progress: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4, gap: 8 },
});
