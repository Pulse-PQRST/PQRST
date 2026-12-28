// F9 9-3 표현 상세 — TopBar(뒤로 · '편집') · 단어 카드(표현 28 · 품사·성 · 태그 · 뜻별 최신 문맥 1개 · '+ 뜻 추가')
//   · 학습 기록(n번 저장함 · 다음 복습 · 저장일) · 아래 '삭제'
//   문맥은 잘라서 한 줄, 누르면 전체 · '+k 이전 ›'을 누르면 지난 문맥까지
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { spoken } from '@/lib/a11y';
import { ask } from '@/lib/ask';
import { useClose } from '@/lib/back';
import { BigWord } from '@/components/BigWord';
import { Marked } from '@/components/Marked';
import { TagPicker } from '@/components/Tags';
import { AddRow, Button, Card, Chip, ErrorText, Loading, Page, T, TopBar, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { type DetailContext, deleteExpression, type ExpressionDetail, fetchExpression, posLabel, savedCount, sourceLabel } from '@/lib/library';
import { useLibraryChanges } from '@/lib/library-changes';
import { dueLabel, shortDate } from '@/lib/dates';
import { dots, keepKatakana, shownForm, shownReading } from '@/lib/text-match';
import { errorMessage } from '@/lib/errors';
import { grammarExtras } from '@/lib/grammar';
import { openScreen } from '@/lib/open-screen';
import { setExpressionTags, tagLabel } from '@/lib/tags';
import { useReconnected } from '@/lib/use-connection';
import { useNow } from '@/lib/use-now';

export default function ExpressionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<ExpressionDetail | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [tagging, setTagging] = useState(false);
  const now = useNow(); // 켜 둔 채 날이 바뀌면 '내일'이 '오늘'로

  // 먼저 부른 응답이 늦게 와서 고치기 전 내용으로 되돌리지 않게, 이미 받은 것보다 앞서 부른 것은 버린다
  const asked = useRef(0);
  const got = useRef(0);
  const load = useCallback(() => {
    const n = ++asked.current;
    const late = () => {
      if (n <= got.current) return true;
      got.current = n;
      return false;
    };
    return fetchExpression(id)
      .then((x) => {
        if (late()) return;
        setData(x);
        setError(null);
      })
      .catch((e) => {
        if (!late()) setError(errorMessage(e));
      });
  }, [id]);
  // 편집이나 뜻 추가를 저장하면 새로 받을 때까지 비운다. 옛 뜻이 남으면 저장되지 않은 것처럼 보인다
  useLibraryChanges((x) => {
    if (!('edited' in x) || x.edited !== id) return;
    got.current = asked.current;
    setData(undefined);
    setError(null);
    load();
  });

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useReconnected(load);
  // 다시 부르는 동안은 처음처럼 기다리는 표시를 보인다
  const retry = () => {
    setError(null);
    load();
  };

  const close = useClose();
  const top = (
    <TopBar
      onBack={() => router.back()}
      right={
        data
          ? { label: t.common.edit, onPress: () => openScreen({ pathname: '/expression/[id]/edit', params: { id } }), disabled: deleting }
          : undefined
      }
    />
  );

  if (data === undefined && !error) return <Loading top={top} />;
  if (!data)
    return (
      <Page top={top}>
        {error ? (
          <>
            <ErrorText>{error}</ErrorText>
            <Button title={t.common.retry} kind="secondary" onPress={retry} />
          </>
        ) : (
          <T v="sub">{t.errors.notFound}</T>
        )}
      </Page>
    );

  const first = data.senses[0];
  const pos = first ? posLabel(first.pos, first.grammar) : null;
  const extras = first ? grammarExtras(first.grammar) : [];
  // 읽기(ja·zh)는 뜻마다 다를 수 있음 — 같으면 표현 옆에 한 번, 다르면 뜻마다
  const word = data.base_form ?? data.text;
  const readings = [...new Set(data.senses.flatMap((s) => (s.reading ? [keepKatakana(s.reading, word)] : [])))];
  const reading = readings.length === 1 ? shownReading(readings[0], word) : null;
  const dues = data.senses.map((s) => s.due).filter((d): d is string => !!d).sort();

  const remove = async () => {
    const ok = await ask(t.expression.detail.deleteTitle, t.expression.detail.deleteMessage, t.common.delete, {
      destructive: true,
    });
    if (!ok) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteExpression(data.id);
      close();
    } catch (e) {
      setError(errorMessage(e));
      setDeleting(false);
    }
  };

  return (
    <>
      <Page
        top={top}
        locked={deleting}
        footer={
          <>
            {error && <ErrorText>{error}</ErrorText>}
            <Button title={t.common.delete} kind="ghost" loading={deleting} onPress={remove} />
          </>
        }
      >
        <Card tone="strong" style={{ gap: 12 }}>
          <View style={{ gap: 4 }}>
            <BigWord size={28} maxScale={2} inset={37}>
              {data.base_form ?? data.text}
            </BigWord>
            {reading && <T v="sub">{reading}</T>}
            {(pos || extras.length > 0) && <T v="sub">{dots([pos, ...extras])}</T>}
          </View>
          <View style={styles.tags}>
            {data.tags.map((x) => (
              <Chip key={x.id} label={tagLabel(x)} onPress={() => setTagging(true)} />
            ))}
            <Chip tone="add" label={t.tags.add} accessibilityLabel={t.tags.edit} onPress={() => setTagging(true)} />
          </View>
          {data.senses.map((s, i) => (
            <SenseBlock
              key={s.id}
              n={i + 1}
              meaning={readings.length > 1 && s.reading ? `${s.meaning} (${keepKatakana(s.reading, word)})` : s.meaning}
              tip={s.tip}
              expression={data.base_form ?? data.text}
              saved={data.text}
              contexts={data.contexts.filter((x) => x.sense_id === s.id)}
            />
          ))}
          <AddRow label={t.expression.addSenseRow} onPress={() => openScreen({ pathname: '/expression/[id]/add-sense', params: { id } })} />
        </Card>

        <Card style={styles.stats}>
          <Stat value={t.expression.detail.savedTimes(savedCount(data))} label={t.expression.detail.savedLabel} />
          <Stat value={dueLabel(dues[0] ?? null, new Date(now)) ?? '—'} label={t.expression.detail.nextReview} />
          <Stat value={shortDate(data.created_at)} label={t.expression.detail.savedDate} />
        </Card>
      </Page>
      <TagPicker
        visible={tagging}
        onClose={() => setTagging(false)}
        selected={data.tags}
        onSave={async (tags) => {
          await setExpressionTags(
            data.id,
            tags.map((x) => x.id),
          );
          // 다시 받을 때까지 옛 태그가 보이면, 그사이 시트를 다시 열어 저장할 때 방금 고른 것이 빠진다. 순서는 있던 것 먼저
          const kept = data.tags.filter((x) => tags.some((y) => y.id === x.id));
          got.current = asked.current;
          setData({ ...data, tags: [...kept, ...tags.filter((x) => !kept.some((y) => y.id === x.id))] });
          setTagging(false);
          load();
        }}
      />
    </>
  );
}

function SenseBlock({
  n,
  meaning,
  tip,
  expression,
  saved,
  contexts,
}: {
  n: number;
  meaning: string;
  tip: string | null;
  /** 예문에서 형광으로 칠할 표현 (사전형) */
  expression: string;
  /** 처음 저장한 꼴 */
  saved: string;
  contexts: DetailContext[];
}) {
  const c = useColors();
  const [full, setFull] = useState(false);
  const [past, setPast] = useState(false);
  const [latest, ...older] = contexts;
  const source = (x: DetailContext) => `${sourceLabel(x)} · ${shortDate(x.saved_at)}`;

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
              // 문장이 없으면 펼칠 것도 없다
              onPress={x.sentence ? () => setFull((v) => !v) : undefined}
              accessibilityRole={x.sentence ? 'button' : 'text'}
              accessibilityLabel={spoken([x.sentence ?? t.common.noContext, full && x.translation, source(x)])}
              accessibilityHint={!x.sentence ? undefined : full ? t.expression.detail.hideContext : t.expression.detail.showContext}
              style={{ gap: 2, paddingTop: i ? 8 : 0 }}
            >
              <View style={styles.sentenceRow}>
                <T v="sub" style={{ color: c.text, flexShrink: 1 }} numberOfLines={full ? undefined : 1}>
                  {x.sentence ? <Marked sentence={x.sentence} expressions={[shownForm(x, expression, saved)]} /> : t.common.noContext}
                </T>
                {/* 문장이 길어 '…'로 줄어도 화살표는 남게 따로 둔다 */}
                {x.sentence && !full && <T v="sub">›</T>}
              </View>
              {full && x.translation && <T v="caption">{x.translation}</T>}
              <T v="tiny">{source(x)}</T>
            </Pressable>
          ))}
          {older.length > 0 && (
            <Pressable onPress={() => setPast((v) => !v)} hitSlop={8} accessibilityRole="button">
              <T v="tiny" style={{ paddingTop: 6 }}>
                {past ? t.expression.detail.collapseOlder : t.expression.detail.showOlder(older.length)}
              </T>
            </Pressable>
          )}
        </View>
      ) : (
        <View style={[styles.context, { backgroundColor: c.fill }]}>
          <T v="tiny">{t.expression.noExample}</T>
        </View>
      )}
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }} accessible accessibilityLabel={spoken([label, value])}>
      {/* 큰 글씨에서 날짜가 두 줄로 잘리지 않게 */}
      <T style={[styles.statValue, { color: c.text }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.5}>
        {value}
      </T>
      <T v="tiny" style={{ color: c.sub, textAlign: 'center' }}>
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  context: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  sentenceRow: { flexDirection: 'row', gap: 4 },
  stats: { flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 8 },
  statValue: { fontSize: 22, fontWeight: '700', lineHeight: 26 },
});
