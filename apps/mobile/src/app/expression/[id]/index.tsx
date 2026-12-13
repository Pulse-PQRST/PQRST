// F9 9-3 표현 상세 — TopBar(뒤로 · '편집') · 단어 카드(표현 28 · 품사·성 · 뜻별 최신 문맥 1개 · '+ 뜻 추가')
//   · 학습 기록(n번 저장함 · 다음 복습 · 저장일) · 아래 '삭제'
//   문맥은 잘라서 한 줄, 누르면 전체 · '+k 이전 ›'을 누르면 지난 문맥까지
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { AddSenseSheet } from '@/components/AddSenseSheet';
import { AddRow, Button, Card, ErrorText, Loading, Page, T, TopBar, useColors } from '@/components/ui';
import {
  type DetailContext,
  deleteExpression,
  dueLabel,
  type ExpressionDetail,
  fetchExpression,
  posLabel,
  savedCount,
  shortDate,
  sourceLabel,
} from '@/lib/library';
import { errorMessage } from '@/lib/errors';
import { grammarExtras } from '@/lib/lang';

export default function ExpressionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const [data, setData] = useState<ExpressionDetail | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(
    () =>
      fetchExpression(id)
        .then(setData)
        .catch((e) => setError(errorMessage(e))),
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const top = (
    <TopBar
      onBack={() => router.back()}
      right={
        data
          ? { label: '편집', onPress: () => router.push({ pathname: '/expression/[id]/edit', params: { id } }) }
          : undefined
      }
    />
  );

  if (data === undefined && !error) return <Loading />;
  if (!data)
    return (
      <Page top={top}>
        {error ? <ErrorText>{error}</ErrorText> : <T v="sub">찾을 수 없어요.</T>}
      </Page>
    );

  const first = data.senses[0];
  const pos = first ? posLabel(first.pos, first.grammar) : null;
  const extras = first ? grammarExtras(first.grammar) : [];
  // 읽기(ja·zh)는 뜻마다 다를 수 있음 — 같으면 표현 옆에 한 번, 다르면 뜻마다 (§14.3)
  const readings = [...new Set(data.senses.map((s) => s.reading).filter((r): r is string => !!r))];
  const dues = data.senses.map((s) => s.due).filter((d): d is string => !!d).sort();

  const remove = () =>
    Alert.alert('이 표현을 삭제할까요?', '저장한 뜻과 문맥, 퀴즈 기록이 함께 사라져요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          setDeleting(true);
          try {
            await deleteExpression(data.id);
            router.back();
          } catch (e) {
            setError(errorMessage(e));
            setDeleting(false);
          }
        },
      },
    ]);

  return (
    <>
      <Page top={top} footer={<Button title="삭제" kind="ghost" loading={deleting} onPress={remove} />}>
        <Card tone="strong" style={{ gap: 12 }}>
          <View style={{ gap: 4 }}>
            <T style={[styles.word, { color: c.text }]}>{data.base_form ?? data.text}</T>
            {readings.length === 1 && <T v="sub">{readings[0]}</T>}
            {(pos || extras.length > 0) && <T v="sub">{[pos, ...extras].filter(Boolean).join(' · ')}</T>}
          </View>
          {data.senses.map((s, i) => (
            <SenseBlock
              key={s.id}
              n={i + 1}
              meaning={readings.length > 1 && s.reading ? `${s.meaning} (${s.reading})` : s.meaning}
              tip={s.tip}
              contexts={data.contexts.filter((x) => x.sense_id === s.id)}
            />
          ))}
          <AddRow label="+ 뜻 추가" onPress={() => setAdding(true)} />
        </Card>

        <Card style={styles.stats}>
          <Stat value={`${savedCount(data)}번`} label="저장함" />
          <Stat value={dueLabel(dues[0] ?? null) ?? '—'} label="다음 복습" />
          <Stat value={shortDate(data.created_at)} label="저장일" />
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
      </Page>
      <AddSenseSheet expressionId={data.id} visible={adding} onClose={() => setAdding(false)} onAdded={load} />
    </>
  );
}

function SenseBlock({
  n,
  meaning,
  tip,
  contexts,
}: {
  n: number;
  meaning: string;
  tip: string | null;
  contexts: DetailContext[];
}) {
  const c = useColors();
  const [full, setFull] = useState(false);
  const [past, setPast] = useState(false);
  const [latest, ...older] = contexts;

  return (
    <View style={{ gap: 4 }}>
      <T v="item">
        {n}. {meaning}
      </T>
      {tip && <T v="caption">{tip}</T>}
      {latest ? (
        <View style={[styles.context, { backgroundColor: c.fill }]}>
          {(past ? contexts : [latest]).map((x, i) => (
            <Pressable
              key={x.id}
              onPress={() => setFull((v) => !v)}
              accessibilityRole="button"
              accessibilityHint="문맥 전체 보기"
              style={{ gap: 2, paddingTop: i ? 8 : 0 }}
            >
              <T v="sub" style={{ color: c.text }} numberOfLines={full ? undefined : 1}>
                {x.sentence ?? '(문맥 없음)'}
                {full ? '' : ' ›'}
              </T>
              {full && x.translation && <T v="caption">{x.translation}</T>}
              <T v="tiny">
                {x.source === 'llm_import' && x.source_app ? x.source_app : sourceLabel(x.source)} · {shortDate(x.saved_at)}
              </T>
            </Pressable>
          ))}
          {older.length > 0 && (
            <Pressable onPress={() => setPast((v) => !v)} hitSlop={8} accessibilityRole="button">
              <T v="tiny" style={{ paddingTop: 6 }}>
                {past ? '지난 문맥 접기' : `+${older.length} 이전 ›`}
              </T>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={[styles.context, { backgroundColor: c.fill }]}>
          <T v="tiny">출처 없음 (직접 추가)</T>
        </View>
      )}
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <T style={[styles.statValue, { color: c.text }]}>{value}</T>
      <T v="tiny" style={{ color: c.sub }}>
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  word: { fontSize: 28, fontWeight: '700', lineHeight: 34 },
  context: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  stats: { flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 8 },
  statValue: { fontSize: 22, fontWeight: '700', lineHeight: 26 },
});
