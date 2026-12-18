// 6-5 퀴즈 결과 — '오늘 푼 문제 N개 · 만든 문장 N개' + 오늘 목표 달성 여부 + 틀린 문제·작문 피드백 + 오늘 본 표현
//   다음 세트: 오늘 남은 문제가 있으면 '한 세트 더 풀기', 없으면 기한 전 카드라도 있을 때 '추가 학습하기'
import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Icon, ListItem, Page, SectionLabel, T, useColors } from '@/components/ui';
import { fetchExtraQuiz, fetchTodayQuiz, expressionIdsBySense, type SessionSummary } from '@/lib/quiz';

import { type Outcome, type Mode, isCompose } from './model';

// 6-5 퀴즈 완료 · 결과
export function Result({
  outcomes,
  summary,
  mode,
  top,
  onAgain,
}: {
  outcomes: Outcome[];
  summary: SessionSummary | null;
  mode: Mode;
  top: ReactNode;
  onAgain: (mode: Mode) => void;
}) {
  const c = useColors();
  // 다음 세트: 오늘 남은 문제가 있으면 '한 세트 더 풀기', 없으면 기한 전 카드라도 있을 때 '추가 학습하기'. 확인 전·실패면 숨김
  const [next, setNext] = useState<Mode | null>(null);
  useEffect(() => {
    (async () => {
      if ((await fetchTodayQuiz(1)).length) return setNext('today');
      if ((await fetchExtraQuiz(1)).length) return setNext('extra');
      setNext(null);
    })().catch(() => setNext(null));
  }, []);
  // 플래시카드는 '다시'(1)만 틀린 문제. '어려움'은 기억은 한 것
  const correct = (o: Outcome) => (o.rating ? o.rating >= 2 : o.result?.is_correct === true);
  const rateLabel: Record<number, string> = { 1: '다시', 2: '어려움', 3: '쉬움', 4: '쉬움' };
  // 정답·오답 수 대신 '오늘 푼 문제 N개 · 만든 문장 N개'. 푼 문제는 오늘 모든 세션의 합(서버 값), 없으면 이번 세트
  const seen = outcomes.filter((o, i) => outcomes.findIndex((x) => x.item.sense_id === o.item.sense_id) === i);
  const written = outcomes.filter((o) => isCompose(o.item) && (o.answer ?? '').trim()).length;
  const solvedHere = outcomes.filter((o) => o.rating || o.result || o.pending).length;
  const solved = summary?.solved_today ?? solvedHere;
  const goal = summary?.goal ?? null;
  const [exprIds, setExprIds] = useState<Record<string, string>>({});
  useEffect(() => {
    expressionIdsBySense(seen.map((o) => o.item.sense_id))
      .then(setExprIds)
      .catch(() => setExprIds({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const review = outcomes.filter((o) => !correct(o) || (isCompose(o.item) && o.result?.feedback?.text));

  return (
    // 덩어리 구분은 간격(32) + 섹션 제목. 구분선·블록 안 씀
    <Page
      top={top}
      contentStyle={{ gap: 32 }}
      footer={
        <>
          {next && <Button title={next === 'today' ? '한 세트 더 풀기' : '추가 학습하기'} onPress={() => onAgain(next)} />}
          <Button title="홈으로" kind={next ? 'secondary' : 'primary'} onPress={() => router.back()} />
        </>
      }
    >
      <View style={{ gap: 16 }}>
        <View style={[styles.celebrate, { backgroundColor: c.fill }]}>
          <Icon name="check" size={56} color={c.success} />
        </View>
        <View style={{ gap: 8 }}>
          <T v="display">{mode === 'extra' ? '추가 학습 끝!' : '오늘 퀴즈 끝!'}</T>
          <T v="text" style={{ color: c.sub }}>
            오늘 푼 문제 {solved}개 · 만든 문장 {written}개
          </T>
          {summary?.goal_met === true && (
            <T v="text" style={{ color: c.success, fontWeight: '700' }}>
              오늘 목표 달성 · 연속 {summary.streak_days}일
            </T>
          )}
          {summary?.goal_met === false && goal !== null && (
            <T v="text">
              오늘 목표({goal}문제)까지 {Math.max(0, goal - solved)}문제 남았어요 · 남은 복습이나 추가 학습으로 채우면 연속 학습이 이어져요
            </T>
          )}
        </View>
      </View>
      {review.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionLabel>틀린 문제 · 작문 피드백</SectionLabel>
          {review.map((o, i) => (
            <ReviewRow
              key={o.item.quiz_item_id}
              o={o}
              wrong={!correct(o)}
              rateLabel={o.rating ? rateLabel[o.rating] : undefined}
              divider={i < review.length - 1}
            />
          ))}
        </View>
      )}
      {seen.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionLabel>오늘 본 표현</SectionLabel>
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
                        router.back(); // 퀴즈는 전체 화면 모달이라 닫고 상세로
                        router.push({ pathname: '/expression/[id]', params: { id } });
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
  const compose = isCompose(o.item);
  const type = o.rating ? '플래시카드' : compose ? '작문' : '빈칸';
  const rows: { label: string; value: string; tone?: 'error' | 'success' | 'sub' }[] = o.rating
    ? [{ label: '내 선택', value: rateLabel ?? '', tone: 'error' }]
    : compose
      ? [
          { label: '내 문장', value: o.answer?.trim() || '(비움)', tone: 'sub' },
          { label: '피드백', value: o.result?.feedback?.text ?? (o.result ? '' : '채점 결과를 받지 못했어요') },
        ]
      : [
          { label: '내 답', value: o.answer?.trim() || '(모름)', tone: 'error' },
          { label: '정답', value: o.result?.correct_answer ?? o.item.expression, tone: 'success' },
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
      <View style={styles.reviewHead}>
        <T v="item" style={{ flexShrink: 1 }}>
          {o.item.expression}
        </T>
        <View style={[styles.typeTag, { backgroundColor: c.fill }]}>
          <T v="tiny" style={{ color: c.sub }}>
            {type}
          </T>
        </View>
        <View style={{ flex: 1 }} />
        <T v="meta" style={{ color: wrong ? c.error : c.sub }}>
          {wrong ? '오답' : '피드백'}
        </T>
      </View>
      {o.item.meaning ? <T v="sub">{o.item.meaning}</T> : null}
      {rows
        .filter((r) => r.value)
        .map((r) => (
          <View key={r.label} style={styles.reviewLine}>
            <T v="caption" style={styles.reviewLabel}>
              {r.label}
            </T>
            <T
              v="text"
              style={[{ flex: 1 }, r.tone && { color: toneColor[r.tone] }, r.tone === 'success' && { fontWeight: '700' }]}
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
  reviewLabel: { width: 44, lineHeight: 19 },
  reviewLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  reviewRow: { paddingVertical: 14, gap: 6 },
  typeTag: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
});
