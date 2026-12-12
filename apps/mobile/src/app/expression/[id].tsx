// F9 9-3·9-4 표현 상세 — 뜻 목록 · "N번 저장함" · 문맥 · 뜻 직접 추가('취소'와 '저장' 같은 크기) · 삭제
//   성 표기는 성이 있는 언어의 명사만 (article이 있을 때만)
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Body, Button, Card, Center, Heading, Small, Sub, Title, useColors } from '@/components/ui';
import { addSense, deleteExpression, deleteSense, type ExpressionDetail, fetchExpression } from '@/lib/library';

export default function ExpressionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const [data, setData] = useState<ExpressionDetail | null | undefined>(undefined);
  const [adding, setAdding] = useState(false);
  const [meaning, setMeaning] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchExpression(id)
        .then(setData)
        .catch((e) => setError(e instanceof Error ? e.message : String(e))),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (error && data === undefined)
    return (
      <Center>
        <Sub>{error}</Sub>
      </Center>
    );
  if (data === undefined)
    return (
      <Center>
        <ActivityIndicator />
      </Center>
    );
  if (data === null)
    return (
      <Center>
        <Sub>찾을 수 없어요.</Sub>
      </Center>
    );

  const article = data.senses.find((s) => s.article)?.article;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await addSense(data.id, meaning.trim());
      setMeaning('');
      setAdding(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : '추가하지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () =>
    Alert.alert('이 표현을 지울까요?', '퀴즈에도 더 나오지 않아요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: async () => {
          await deleteExpression(data.id);
          router.back();
        },
      },
    ]);

  const confirmDeleteSense = (senseId: string) =>
    Alert.alert('이 뜻을 지울까요?', undefined, [
      { text: '취소', style: 'cancel' },
      { text: '삭제', style: 'destructive', onPress: async () => (await deleteSense(senseId), load()) },
    ]);

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={styles.screen}
    >
      <Stack.Screen options={{ title: '' }} />
      <Title>
        {article ? `${article} ` : ''}
        {data.base_form ?? data.text}
      </Title>
      {data.base_form && data.base_form !== data.text && <Sub>저장한 형태: {data.text}</Sub>}
      <Small>{data.contexts.length}번 저장함</Small>

      <Heading style={{ marginTop: 8 }}>뜻</Heading>
      {data.senses.map((s) => (
        <Card key={s.id}>
          <View style={styles.senseHead}>
            <Body style={{ flex: 1, fontWeight: '600' }}>{s.meaning}</Body>
            {s.cefr_level && <Small>{s.cefr_level}</Small>}
            {data.senses.length > 1 && (
              <Pressable onPress={() => confirmDeleteSense(s.id)} hitSlop={8}>
                <Small style={{ color: c.danger }}>삭제</Small>
              </Pressable>
            )}
          </View>
          {data.contexts
            .filter((x) => x.sense_id === s.id)
            .map((x) => (
              <Sub key={x.id}>
                “{x.sentence ?? '(문맥 없음)'}” · {new Date(x.saved_at).toLocaleDateString('ko-KR')}
                {x.source_app ? ` · ${x.source_app}` : ''}
              </Sub>
            ))}
          {s.created_by === 'user' && <Small>직접 추가한 뜻</Small>}
        </Card>
      ))}

      {adding ? (
        <Card>
          <TextInput
            autoFocus
            value={meaning}
            onChangeText={setMeaning}
            placeholder="새 뜻"
            placeholderTextColor={c.sub}
            style={[styles.input, { color: c.text, borderColor: c.border }]}
          />
          {error && <Small style={{ color: c.danger }}>{error}</Small>}
          <View style={styles.twoButtons}>
            <Button title="취소" kind="secondary" style={{ flex: 1 }} onPress={() => setAdding(false)} />
            <Button title="저장" style={{ flex: 1 }} disabled={!meaning.trim()} loading={busy} onPress={save} />
          </View>
        </Card>
      ) : (
        <Button title="뜻 추가" kind="secondary" onPress={() => setAdding(true)} />
      )}

      <Pressable onPress={confirmDelete} style={{ alignSelf: 'center', marginTop: 24 }} hitSlop={8}>
        <Small style={{ color: c.danger }}>표현 삭제</Small>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 10 },
  senseHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 16,
  },
  twoButtons: { flexDirection: 'row', gap: 10 },
});
