// F5 검토 탭 목록 (5-1) — 분석 중 · 검토할 표현 N개 · 실패(다시 시도) · 이미 저장됨(F7) · 자동 저장됨
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';

import { Body, Button, Center, Chevron, Row, Small, Sub, Title, useColors } from '@/components/ui';
import { useInbox } from '@/lib/inbox';
import { type Capture, inboxState, relativeTime, retryAnalysis } from '@/lib/review';

export default function ReviewTab() {
  const { captures, loading, error, refresh } = useInbox();
  const [refreshing, setRefreshing] = useState(false);
  const visible = captures.filter((c) => inboxState(c) !== 'done');

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.list}
      data={visible}
      keyExtractor={(c) => c.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      ListHeaderComponent={<Title>검토</Title>}
      ListEmptyComponent={
        loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} />
        ) : (
          <Center>
            <Sub style={{ textAlign: 'center' }}>
              {error ?? '다른 앱에서 문장을 공유하고\n‘표현 저장’을 누르면 여기에 보여요.'}
            </Sub>
          </Center>
        )
      }
      renderItem={({ item }) => <InboxRow capture={item} onChanged={refresh} />}
    />
  );
}

function preview(c: Capture): string {
  if (c.image_path) return c.source_app ? `스크린샷 · ${c.source_app}` : '스크린샷';
  const t = (c.raw_text ?? '').replace(/\s+/g, ' ');
  return t.length > 70 ? `${t.slice(0, 70)}…` : t;
}

function InboxRow({ capture, onChanged }: { capture: Capture; onChanged: () => void }) {
  const c = useColors();
  const state = inboxState(capture);
  const [retrying, setRetrying] = useState(false);
  const pending = capture.candidates.filter((x) => x.state === 'pending').length;
  const saved = capture.candidates.filter((x) => x.state === 'saved').length;

  const retry = async () => {
    setRetrying(true);
    await retryAnalysis(capture.id);
    setRetrying(false);
    onChanged();
  };

  const status = {
    analyzing: <Small>분석 중…</Small>,
    stuck: <Small style={{ color: c.danger }}>분석이 오래 걸려요</Small>,
    failed: <Small style={{ color: c.danger }}>분석하지 못했어요</Small>,
    pending: <Small style={{ color: c.accent, fontWeight: '600' }}>검토할 표현 {pending}개</Small>,
    duplicate: <Small>이미 저장된 표현이에요</Small>,
    auto_saved: <Small>자동 저장됨 {saved}개</Small>,
    done: null,
  }[state];

  const right =
    state === 'analyzing' ? (
      <ActivityIndicator />
    ) : state === 'failed' || state === 'stuck' ? (
      <Button title="다시 시도" kind="secondary" onPress={retry} loading={retrying} style={styles.retry} />
    ) : (
      <Chevron />
    );

  return (
    <Row onPress={state === 'analyzing' ? undefined : () => router.push(`/capture/${capture.id}`)} right={right}>
      <Body numberOfLines={2}>{preview(capture)}</Body>
      <View style={styles.meta}>
        {status}
        <Small> · {relativeTime(capture.created_at)}</Small>
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  list: { padding: 20, gap: 10 },
  meta: { flexDirection: 'row', alignItems: 'center' },
  retry: { minHeight: 36, paddingHorizontal: 12 },
});
