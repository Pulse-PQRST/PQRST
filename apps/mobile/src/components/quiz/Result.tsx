// 6-5 퀴즈 결과 — '오늘 푼 문제 N개 · 이번에 쓴 문장 N개' + 오늘 목표 달성 여부 + 틀린 문제·작문 피드백 + 이번에 본 표현
//   다음 세트: 오늘 남은 문제가 있으면 '이어서 학습', 없으면 더 풀 카드가 있을 때 '추가 학습하기'
import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Button, ErrorText, Icon, ListItem, Page, SectionLabel, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { markStudied } from '@/lib/home-visit';
import { localDate } from '@/lib/dates';
import { useProfile } from '@/lib/profile';
import { openScreen } from '@/lib/open-screen';
import { expressionIdsBySense, fetchTodayStatus, type SessionSummary } from '@/lib/quiz';
import { currentStreak } from '@/lib/streak';
import { answerWithReading } from '@/lib/text-match';
import { useReconnected } from '@/lib/use-connection';

import { type Outcome, type Mode, correctedAnswer, isCompose, isUngraded, modelAnswer } from './model';
import { FinishShow } from './FinishShow';
import { firstAttempts } from './queue';
import { StreakRoll } from './StreakRoll';

/** 글씨가 크면 라벨 칸(58)에 한 글자씩 들어가므로 위아래로 쌓는다 */
const useStacked = () => useWindowDimensions().fontScale > 1.3;

// 6-5 퀴즈 완료 · 결과
export function Result({
  outcomes,
  summary,
  firstGoal,
  onSaveAgain,
  mode,
  top,
  onAgain,
}: {
  outcomes: Outcome[];
  summary: SessionSummary | null;
  /** 이 세트로 오늘 목표를 처음 채웠다 → 체크 대신 연속 일수가 넘어간다 */
  firstGoal: boolean;
  /** 세션을 닫지 못했을 때만: 다시 저장 */
  onSaveAgain?: () => Promise<void>;
  mode: Mode;
  top: ReactNode;
  onAgain: (mode: Mode) => void;
}) {
  const c = useColors();
  const stacked = useStacked();
  const { profile } = useProfile();
  const streak = currentStreak(profile.streak_days, profile.last_study_date, localDate());
  // 다음 세트 버튼. 확인 전·실패면 숨김
  const [next, setNext] = useState<Mode | null>(null);
  const unsaved = !!onSaveAgain;
  const [saving, setSaving] = useState(false);
  useEffect(() => markStudied(), []);
  useEffect(() => {
    const load = () =>
      fetchTodayStatus()
        .then((s) => setNext(s.remaining ? 'today' : s.extra ? 'extra' : null))
        .catch(() => setNext(null));
    load();
    // 결과를 켜 둔 채 날이 바뀌면 오늘 덱이 새로 생긴다
    const sub = AppState.addEventListener('change', (s) => s === 'active' && load());
    return () => sub.remove();
  }, [unsaved]);
  // 플래시카드는 '다시'(1)만 틀린 문제. '어려움'은 기억은 한 것
  const correct = (o: Outcome) => (o.rating ? o.rating >= 2 : o.result?.is_correct === true);
  const rateLabel: Record<number, string> = {
    1: t.quiz.rating.again,
    2: t.quiz.rating.hard,
    3: t.quiz.rating.easy,
    4: t.quiz.rating.easy,
  };
  // 정답·오답 수 대신 '오늘 푼 문제 N개 · 이번에 쓴 문장 N개'. 푼 문제는 오늘 모든 세션의 합(서버 값). 못 받았으면 이번 세트의 수를 '이번에 푼 문제'로. 쓴 문장은 이번 세트
  const seen = outcomes.filter((o, i) => outcomes.findIndex((x) => x.item.sense_id === o.item.sense_id) === i);
  const written = outcomes.filter((o) => isCompose(o.item) && (o.answer ?? '').trim()).length;
  const solvedHere = outcomes.filter((o) => o.rating || o.result).length;
  const solved = summary?.solved_today ?? solvedHere;
  // 남은 문제는 서버 값 (목표까지 남은 수와 풀 카드 수 중 작은 것). 옛 서버면 목표에서 뺀다
  const left = summary?.remaining ?? Math.max(0, (summary?.goal ?? 0) - solved);
  const [exprIds, setExprIds] = useState<Record<string, string>>({});
  // 못 받으면 '이번에 본 표현'을 눌러도 열리지 않는다 → 다시 연결되면 또 받는다
  const loadIds = () => {
    expressionIdsBySense(seen.map((o) => o.item.sense_id))
      .then(setExprIds)
      .catch(() => {});
  };
  useEffect(() => {
    loadIds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useReconnected(() => {
    if (seen.some((o) => !exprIds[o.item.sense_id])) loadIds();
  });
  // 플래시카드 '다시'는 세트 뒤에 다시 나와 결과가 여러 개 생긴다 → 문제마다 첫 결과만 (첫 결과가 '다시'라 틀린 문제에 남음)
  const review = firstAttempts(outcomes).filter((o) => !correct(o) || (isCompose(o.item) && o.result?.feedback?.text));
  const composed = review.filter((o) => isCompose(o.item)).length;

  return (
    // 덩어리 구분은 간격(32) + 섹션 제목. 구분선·블록 안 씀
    <Page
      top={top}
      contentStyle={{ gap: 32 }}
      footer={
        <>
          {onSaveAgain && (
            <>
              <ErrorText>{t.quiz.result.unsaved}</ErrorText>
              <Button
                title={t.quiz.result.saveAgain}
                loading={saving}
                onPress={async () => {
                  setSaving(true);
                  await onSaveAgain();
                  setSaving(false);
                }}
              />
            </>
          )}
          {!onSaveAgain && next && <Button title={next === 'today' ? t.quiz.result.again : t.quiz.result.extra} settle onPress={() => onAgain(next)} />}
          <Button title={t.quiz.result.home} settle kind={onSaveAgain || next ? 'secondary' : 'primary'} onPress={() => router.back()} />
        </>
      }
    >
      <View style={{ gap: 16 }}>
        {firstGoal && summary ? (
          <StreakRoll streak={summary.streak_days} />
        ) : mode === 'extra' && !unsaved ? (
          <FinishShow words={seen.map((o) => o.item.expression)} />
        ) : (
          <View style={[styles.celebrate, { backgroundColor: c.fill }]}>
            <Icon name="check" size={56} color={c.success} />
          </View>
        )}
        <View style={{ gap: 8 }}>
          <T v="display">{mode === 'extra' ? t.quiz.result.extraTitle : !summary?.goal_met || left ? t.quiz.result.setTitle : t.quiz.result.title}</T>
          <T v="text" style={{ color: c.sub }}>
            {t.quiz.result.stats(solved, written, summary?.solved_today != null, stacked)}
          </T>
          {summary?.goal_met === true && (
            <T v="text" style={{ color: c.success, fontWeight: '700' }}>
              {left ? t.quiz.result.goalMetLeft(left, summary.streak_days) : t.quiz.result.goalMet(summary.streak_days)}
            </T>
          )}
          {summary?.goal_met === false && <T v="text">{left ? t.quiz.result.goalLeft(left, streak) : t.quiz.result.goalOneMore(streak)}</T>}
        </View>
      </View>
      {review.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionLabel>{t.quiz.result.reviewSection[!composed ? 'wrong' : composed === review.length ? 'compose' : 'both']}</SectionLabel>
          {review.map((o, i) => (
            <ReviewRow
              key={o.item.quiz_item_id}
              o={o}
              wrong={!correct(o) && !isUngraded(o)}
              rateLabel={o.rating ? rateLabel[o.rating] : undefined}
              divider={i < review.length - 1}
            />
          ))}
        </View>
      )}
      {seen.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionLabel>{t.quiz.result.seenSection}</SectionLabel>
          {seen.map((o, i) => {
            const id = exprIds[o.item.sense_id];
            return (
              <ListItem
                key={o.item.sense_id}
                title={o.item.expression}
                sub={o.item.meaning}
                divider={i < seen.length - 1}
                onPress={
                  id
                    ? () => {
                        // 퀴즈는 전체 화면 모달이라 닫고 상세로
                        openScreen({ pathname: '/expression/[id]', params: { id } }, { closeFirst: true });
                      }
                    : undefined
                }
              />
            );
          })}
        </View>
      )}
    </Page>
  );
}

// 틀린 문제·작문 피드백 한 줄
//   1줄: 표현 + 유형 태그 · 오답/피드백 / 2줄: 뜻(같은 표현의 어느 뜻인지) / 그 아래 '라벨 | 값' 줄들
//   값은 라벨 오른쪽 칸 안에서만 줄바꿈 → 길어져도 라벨과 섞이지 않음
function ReviewRow({ o, wrong, rateLabel, divider }: { o: Outcome; wrong: boolean; rateLabel?: string; divider: boolean }) {
  const c = useColors();
  const stacked = useStacked();
  const compose = isCompose(o.item);
  const type = o.rating ? t.quiz.result.types.flashcard : compose ? t.quiz.result.types.compose : t.quiz.result.types.cloze;
  const rows: { label: string; value: string; tone?: 'error' | 'success' | 'sub' }[] = o.rating
    ? [{ label: t.quiz.result.myChoice, value: rateLabel ?? '', tone: 'error' }]
    : compose
      ? [
          { label: t.quiz.result.mySentence, value: o.answer?.trim() || t.quiz.result.blank, tone: 'sub' },
          { label: t.quiz.feedback, value: o.result ? (o.result.feedback?.text ?? '') : t.quiz.result.noGrade },
          { label: t.quiz.compose.corrected, value: correctedAnswer(o) ?? '' },
          { label: t.quiz.compose.modelAnswer, value: modelAnswer(o) ?? '', tone: 'success' },
        ]
      : [
          { label: t.quiz.result.myAnswer, value: o.answer?.trim() || t.quiz.result.unknown, tone: 'error' },
          { label: t.quiz.correct, value: answerWithReading(o.result?.correct_answer ?? o.item.expression, o.item), tone: 'success' },
        ];
  const toneColor = { error: c.error, success: c.success, sub: c.sub } as const;
  return (
    <View
      style={[
        styles.reviewRow,
        divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
      ]}
      accessible
    >
      {stacked && <T v="item">{o.item.expression}</T>}
      <View style={styles.reviewHead}>
        {!stacked && (
          <T v="item" style={{ flexShrink: 1 }}>
            {o.item.expression}
          </T>
        )}
        <View style={[styles.typeTag, { backgroundColor: c.fill }]}>
          <T v="tiny" style={{ color: c.sub }}>
            {type}
          </T>
        </View>
        <View style={{ flex: 1 }} />
        <T v="meta" style={{ color: wrong ? c.error : c.sub }}>
          {wrong ? (compose ? t.quiz.compose.notQuite : t.quiz.wrong) : isUngraded(o) ? t.quiz.compose.ungraded : t.quiz.feedback}
        </T>
      </View>
      {o.item.meaning ? <T v="sub">{o.item.meaning}</T> : null}
      {rows
        .filter((r) => r.value)
        .map((r) => (
          <View key={r.label} style={stacked ? undefined : styles.reviewLine}>
            <T v="caption" style={!stacked && styles.reviewLabel}>
              {r.label}
            </T>
            <T
              v="text"
              style={[!stacked && { flex: 1 }, r.tone && { color: toneColor[r.tone] }, r.tone === 'success' && { fontWeight: '700' }]}
            >
              {r.value}
            </T>
          </View>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  celebrate: { height: 140, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reviewLabel: { width: 58, lineHeight: 19 },
  reviewLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  reviewRow: { paddingVertical: 14, gap: 6 },
  typeTag: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
});
