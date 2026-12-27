// 홈 '오늘의 퀴즈' 카드 — 무엇을 보일지는 lib/home-card.ts
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Skeleton, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { openScreen } from '@/lib/open-screen';
import type { QuizCard as CardState } from '@/lib/home-card';

export function QuizCard({
  card,
  finishedToday,
  reviewCount,
  onStart,
  onRetry,
  onHowToSave,
}: {
  card: CardState;
  /** 오늘 공부했는지. 목표를 채웠는지 모르는 옛 서버에서 대신 본다 */
  finishedToday: boolean;
  /** 검토할 것의 수 */
  reviewCount: number;
  onStart: () => void;
  onRetry: () => void;
  onHowToSave: () => void;
}) {
  return (
    <Card style={{ padding: 20, gap: 4 }}>
      <T v="meta" style={{ fontSize: 13 }}>
        {t.home.quiz.title}
      </T>
      {/* 로딩·숫자·빈 상태가 같은 두 줄 틀 — 언어를 바꿀 때 블럭 높이가 안 바뀌어 아래가 안 움직임 */}
      <View style={styles.lines}>
        <Lines card={card} finishedToday={finishedToday} onHowToSave={onHowToSave} />
      </View>
      <View style={{ gap: 8, marginTop: 16 }}>
        <MainButton card={card} onStart={onStart} onRetry={onRetry} />
        <Button
          title={reviewCount ? t.home.quiz.reviewWithCount(reviewCount) : t.home.quiz.review}
          label={reviewCount ? t.home.quiz.reviewCountLabel(reviewCount) : undefined}
          kind="secondary"
          onPress={() => openScreen('/review')}
        />
      </View>
    </Card>
  );
}

function Lines({ card, finishedToday, onHowToSave }: { card: CardState; finishedToday: boolean; onHowToSave: () => void }) {
  const c = useColors();
  switch (card.kind) {
    case 'loading':
      return (
        <View style={{ gap: 4 }} accessibilityLabel={t.common.loading}>
          <View style={styles.skeletonLine34}>
            <Skeleton width={96} height={24} />
          </View>
          <View style={styles.skeletonLine19}>
            <Skeleton width={150} height={14} />
          </View>
        </View>
      );
    case 'failed':
      return <Title>{t.errors.loadFailed}</Title>;
    case 'left': {
      const { remaining, fresh, done } = card.quiz;
      return (
        <>
          <T style={styles.bigNumber}>{done ? t.home.quiz.left(remaining) : t.common.questions(remaining)}</T>
          <T v="text" style={{ color: c.sub }}>
            {t.home.quiz.breakdown(remaining - fresh, fresh)}
          </T>
        </>
      );
    }
    case 'first':
      return (
        <>
          {/* 두 줄이라 숫자 줄에 맞춘 높이(Title)를 쓰면 줄 사이가 벌어진다 */}
          <T v="title">{t.home.quiz.firstTitle}</T>
          <Pressable onPress={onHowToSave} accessibilityRole="button" hitSlop={8}>
            <T v="text" style={{ color: c.text, textDecorationLine: 'underline' }}>
              {t.home.quiz.howToSave}
            </T>
          </Pressable>
        </>
      );
    case 'finished':
      return (
        <>
          <Title>{(card.quiz.goal_met ?? finishedToday) ? t.home.quiz.doneTitle : t.home.quiz.restTitle}</Title>
          <T v="text" style={{ color: c.sub }}>
            {card.quiz.extra ? t.home.quiz.emptyCaption : t.home.quiz.noExtraCaption}
          </T>
        </>
      );
  }
}

function MainButton({ card, onStart, onRetry }: { card: CardState; onStart: () => void; onRetry: () => void }) {
  const decks = (title: string) => <Button title={title} onPress={() => openScreen('/decks')} />;
  switch (card.kind) {
    case 'loading':
      return <Button title={t.home.quiz.start} disabled onPress={onStart} />;
    case 'failed':
      return <Button title={t.common.retry} onPress={onRetry} />;
    case 'left':
      return <Button title={startTitle(card.quiz.done)} onPress={onStart} />;
    case 'first':
      return decks(t.decks.open);
    case 'finished':
      if (card.next === 'decks') return decks(t.decks.openMore);
      // 오늘 남은 문제가 없어도 더 풀 수 있게 (Anki 맞춤 공부처럼)
      if (card.next === 'extra')
        return <Button title={t.home.quiz.extra} onPress={() => openScreen({ pathname: '/quiz', params: { mode: 'extra' } })} />;
      return <Button title={startTitle(card.quiz.done)} disabled onPress={onStart} />;
  }
}

const startTitle = (done: number) => (done ? t.home.quiz.resume : t.home.quiz.start);

function Title({ children }: { children: string }) {
  return (
    <T v="title" style={styles.title}>
      {children}
    </T>
  );
}

const styles = StyleSheet.create({
  bigNumber: { fontSize: 28, fontWeight: '700', lineHeight: 34 },
  lines: { minHeight: 57, gap: 4, justifyContent: 'center' },
  skeletonLine34: { height: 34, justifyContent: 'center' },
  skeletonLine19: { height: 19, justifyContent: 'center' },
  title: { lineHeight: 34 },
});
