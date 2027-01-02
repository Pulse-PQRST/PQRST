// 카드 연습 — 저장 목록에서 시작한다. 플래시카드만 10장씩, 원하는 만큼 (?lang=, ?tag=)
//   복습이 아니라 연습이다: 채점(/grade)과 세션이 없어 복습 일정·연속학습·하루 목표가 바뀌지 않는다
//   '몰라요'는 퀴즈의 '오늘 다시'처럼 세트 맨 뒤에 다시 나온다. 카드 고르기는 lib/practice.ts
//   끝나면 몰랐던 카드만 다시 볼 수 있다. 카드를 미는 것은 components/practice/SwipeCard.tsx
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { SwipeCard, type SwipeCardHandle } from '@/components/practice/SwipeCard';
import type { Outcome } from '@/components/quiz/model';
import { FlashcardFace } from '@/components/quiz/Questions';
import { advance, missedCards, newSet, progress, type QuizSet } from '@/components/quiz/queue';
import { Button, Center, ErrorText, ListItem, Page, ProgressBar, SectionLabel, T, TopBar, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { markStudied } from '@/lib/home-visit';
import { errorMessage } from '@/lib/errors';
import { logEvent } from '@/lib/events';
import { tapHaptic } from '@/lib/haptics';
import { setSolving } from '@/lib/notifications';
import { pickPractice } from '@/lib/practice';
import { fetchPracticeCards, fetchPracticePool, loadKnown, saveKnown } from '@/lib/practice-cards';
import type { QuizItem } from '@/lib/quiz';
import { useReconnected } from '@/lib/use-connection';

type Phase =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'error'; message: string }
  | { kind: 'running'; set: QuizSet }
  | { kind: 'done'; all: number; missed: ReturnType<typeof missedCards> };

type Prepared = { kind: 'running'; set: QuizSet; known: Set<string> } | { kind: 'empty' } | { kind: 'error'; message: string };

async function prepare(lang: string, tag?: string): Promise<Prepared> {
  try {
    const [pool, seen] = await Promise.all([fetchPracticePool(lang, tag ?? null), loadKnown()]);
    const { ids, known } = pickPractice(pool, seen);
    const items = await fetchPracticeCards(ids);
    return items.length ? { kind: 'running', set: newSet('', items, {}), known } : { kind: 'empty' };
  } catch (e) {
    return { kind: 'error', message: errorMessage(e) };
  }
}

export default function Practice() {
  const c = useColors();
  const { lang, tag } = useLocalSearchParams<{ lang: string; tag?: string }>();
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const outcomes = useRef<Outcome[]>([]);
  const known = useRef(new Set<string>());
  /** 이미 넘어간 칸. 같은 카드에서 두 번 넘어가지 않게 */
  const passed = useRef(-1);
  /** 몰랐던 카드만 다시 보는 중. 방금 본 카드라 '알아요'를 눌러도 이번 바퀴에서 빼지 않는다 */
  const retry = useRef(false);
  /** 들어와서 첫 카드에 답할 때까지만 조작 안내를 보인다. '한 세트 더'에서는 나오지 않는다 */
  const [guide, setGuide] = useState(true);

  const restart = useCallback((retrying: boolean) => {
    outcomes.current = [];
    passed.current = -1;
    retry.current = retrying;
  }, []);
  const apply = useCallback((p: Prepared) => {
    if (p.kind === 'running') {
      known.current = p.known;
      restart(false);
    }
    setPhase(p);
  }, [restart]);
  useEffect(() => {
    prepare(lang, tag).then(apply);
  }, [lang, tag, apply]);
  const again = () => {
    setPhase({ kind: 'loading' });
    prepare(lang, tag).then(apply);
  };
  const retryMissed = (items: QuizItem[]) => {
    restart(true);
    setPhase({ kind: 'running', set: newSet('', items, {}) });
  };
  useReconnected(() => phase.kind === 'error' && again());

  // 연습하는 동안에는 "지금 복습하기" 배너를 띄우지 않는다 (퀴즈와 같다)
  const running = phase.kind === 'running';
  useEffect(() => {
    setSolving(running);
    return () => setSolving(false);
  }, [running]);

  const set = phase.kind === 'running' ? phase.set : null;
  const slot = set?.queue[set.index];
  const { at, total } = set ? progress(set) : { at: 0, total: 1 };

  const answer = (item: QuizItem, knew: boolean) => {
    if (!set || set.index <= passed.current) return;
    passed.current = set.index;
    setGuide(false);
    const outcome: Outcome = { item, answer: null, rating: knew ? 3 : 1, result: null };
    // 처음부터 안 카드만 이번 바퀴에서 뺀다. 한 번이라도 몰랐던 카드는 다음 세트에 또 나올 수 있다
    if (knew && !retry.current && !outcomes.current.some((o) => o.item.sense_id === item.sense_id)) {
      known.current.add(item.sense_id);
      saveKnown(known.current);
    }
    outcomes.current.push(outcome);
    const next = advance(set, outcome);
    if (next) return setPhase({ kind: 'running', set: next });
    const missed = missedCards(outcomes.current);
    const all = new Set(outcomes.current.map((o) => o.item.sense_id)).size;
    logEvent('practice_completed', { lang, tagged: !!tag, retry: retry.current, cards: all, known: all - missed.length });
    markStudied();
    setPhase({ kind: 'done', all, missed });
  };

  const top = <TopBar title={t.practice.title} onBack={() => router.back()} />;

  if (phase.kind === 'done') {
    const { all, missed } = phase;
    return (
      <Page
        top={top}
        contentStyle={{ gap: 32 }}
        footer={
          missed.length > 0 ? (
            <>
              <Button title={t.practice.retry} settle onPress={() => retryMissed(missed.map((o) => o.item))} />
              <View style={styles.row}>
                <Button title={t.practice.finish} settle kind="secondary" style={{ flex: 1 }} onPress={() => router.back()} />
                <Button title={t.practice.again} settle kind="secondary" style={{ flex: 1 }} onPress={again} />
              </View>
            </>
          ) : (
            <>
              <Button title={t.practice.again} settle onPress={again} />
              <Button title={t.practice.finish} settle kind="secondary" onPress={() => router.back()} />
            </>
          )
        }
      >
        <View style={{ gap: 8 }}>
          <T v="display">{t.practice.result(all - missed.length, all)}</T>
          <T v="sub">{t.practice.resultSub}</T>
        </View>
        {missed.length > 0 && (
          <View style={{ gap: 8 }}>
            <SectionLabel>{t.practice.missed}</SectionLabel>
            {missed.map(({ item, times }, i) => (
              <ListItem
                key={item.sense_id}
                title={item.expression}
                sub={item.meaning}
                meta={times > 1 ? t.practice.times(times) : undefined}
                divider={i < missed.length - 1}
              />
            ))}
          </View>
        )}
      </Page>
    );
  }

  if (set && slot)
    return (
      <PracticeCardView
        key={slot.key}
        item={slot.item}
        behind={set.queue.length - set.index - 1}
        first={set.index === 0}
        guide={guide}
        onAnswer={(knew) => answer(slot.item, knew)}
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
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {top}
      <Center>
        {phase.kind === 'loading' && <ActivityIndicator />}
        {phase.kind === 'error' && (
          <>
            <ErrorText>{phase.message}</ErrorText>
            <Button title={t.common.retry} kind="secondary" onPress={again} />
          </>
        )}
        {phase.kind === 'empty' && <T v="heading">{t.practice.empty}</T>}
      </Center>
    </View>
  );
}

function PracticeCardView({
  item,
  behind,
  first,
  guide,
  top,
  onAnswer,
}: {
  item: QuizItem;
  /** 뒤에 남은 카드 수 (다시 나올 카드 포함) */
  behind: number;
  first: boolean;
  guide: boolean;
  top: ReactNode;
  onAnswer: (knew: boolean) => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const card = useRef<SwipeCardHandle>(null);
  const flip = () => {
    tapHaptic();
    setFlipped(true);
  };
  return (
    <Page
      top={top}
      scroll={false}
      footer={
        flipped ? (
          <View style={styles.row}>
            <Button title={t.practice.dontKnow} kind="secondary" style={{ flex: 1 }} settle onPress={() => card.current?.answer(false)} />
            <Button title={t.practice.know} kind="secondary" style={{ flex: 1 }} settle onPress={() => card.current?.answer(true)} />
          </View>
        ) : (
          <Button title={t.quiz.flashcard.flip} settle onPress={flip} />
        )
      }
    >
      <SwipeCard ref={card} enabled={flipped} behind={behind} deal={first} onAnswer={onAnswer}>
        <FlashcardFace item={item} flipped={flipped} onFlip={flip} guide={guide && <Guide flipped={flipped} />} />
      </SwipeCard>
    </Page>
  );
}

/** 옅은 조작 안내 한 줄. 화면 읽기는 아래 버튼을 쓰므로 숨긴다 */
function Guide({ flipped }: { flipped: boolean }) {
  const c = useColors();
  const line = (text: string) => (
    <T v="meta" maxFontSizeMultiplier={1.3} style={{ color: c.hint }}>
      {text}
    </T>
  );
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.guide, !flipped && { justifyContent: 'center' }]}>
      {flipped ? (
        <>
          {line(t.practice.guide.left)}
          {line(t.practice.guide.right)}
        </>
      ) : (
        line(t.practice.guide.flip)
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // 같은 일을 하는 버튼이 아래에 있어 일부러 아주 옅게 둔다
  guide: { opacity: 0.6, alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' },
  row: { flexDirection: 'row', gap: 8 },
  progress: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4, gap: 8 },
});
