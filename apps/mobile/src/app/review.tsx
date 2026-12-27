// F5 5-1 검토 탭 목록 · 5-5 저장 후 목록(토스트)
//   항목: '출처 · 시간' + 상태 칩(분석 중… / 고르기 / 실패 / 저장됨) · 원문 · '후보 N개' 또는 '다시 시도 ›'
//   왼쪽으로 밀어 삭제 · 중복은 여기서 표시하지 않음(저장할 때 F7 안내)
//   위쪽 언어 칩으로 언어별로 볼 수 있다('전체' 포함). 홈 숫자와 탭 배지는 언어와 상관없이 전체 수
//   분석 실패는 빨간 테두리와 빨간 사유 글씨
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { Button, Card, Chip, EmptyState, ErrorText, T, TOAST_ACTION_MS, TopBar, useColors, useToast } from '@/components/ui';
import { t } from '@/i18n';
import { useInbox } from '@/lib/inbox';
import { sourceLabel } from '@/lib/library';
import { LANGUAGES, languageOf } from '@/lib/profile';
import { type Capture, dismiss, errorText, type InboxState, inboxState, relativeTime, retryAnalysis, undismiss } from '@/lib/review';

export default function Review() {
  const c = useColors();
  const params = useLocalSearchParams<{ saved?: string }>();
  const { captures, loading, error, refresh } = useInbox();
  const [refreshing, setRefreshing] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [lang, setLang] = useState<string | null>(null);
  const toast = useToast();

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  // 5-2에서 저장하고 돌아오면 '저장했어요 · N개' (5-5)
  useEffect(() => {
    if (params.saved) {
      toast.show(t.review.savedToast(params.saved));
      router.setParams({ saved: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.saved]);

  const all = captures.filter((x) => inboxState(x) !== 'done' && !hidden.includes(x.id));
  // 목록에 있는 언어만 칩으로 (학습 언어 순서가 아니라 지원 언어 순서)
  const langs = LANGUAGES.map((l) => l.code).filter((code) => all.some((x) => x.lang === code));
  const filter = lang && langs.includes(lang) ? lang : null;
  const list = filter ? all.filter((x) => x.lang === filter) : all;

  // 삭제는 바로 숨기고 3초 '되돌리기' 뒤에 서버에 반영. 화면을 떠나거나 앱을 내리면 바로 보낸다 (그대로 끄면 되살아난다)
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const sending = useRef<Record<string, Promise<void>>>({});
  const unhide = (id: string) => setHidden((h) => h.filter((x) => x !== id));
  const sendDelete = (id: string) => {
    clearTimeout(timers.current[id]);
    delete timers.current[id];
    sending.current[id] = dismiss(id)
      .catch(() => {
        unhide(id);
        toast.show(t.errors.deleteFailed, 'error');
      })
      .then(refresh);
  };
  const flush = useRef(() => {});
  useEffect(() => {
    flush.current = () => Object.keys(timers.current).forEach(sendDelete);
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && flush.current());
    return () => {
      sub.remove();
      flush.current();
    };
  }, []);
  const remove = (id: string) => {
    setHidden((h) => [...h, id]);
    timers.current[id] = setTimeout(() => sendDelete(id), TOAST_ACTION_MS + 400);
    toast.show(t.review.deleted, 'success', {
      label: t.common.undo,
      onPress: async () => {
        const sent = !timers.current[id];
        clearTimeout(timers.current[id]);
        delete timers.current[id];
        if (sent) {
          await sending.current[id];
          await undismiss(id).catch(() => toast.show(t.errors.saveFailed, 'error'));
          await refresh();
        }
        unhide(id);
      },
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar
        title={t.review.title}
        onBack={() => router.back()}
        right={
          <T v="meta" style={{ paddingHorizontal: 12, fontSize: 14 }}>
            {list.length || ''}
          </T>
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
          />
        }
      >
        {error && <ErrorText>{error}</ErrorText>}
        {langs.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label={t.review.allChip(all.length)} selected={!filter} onPress={() => setLang(null)} />
            {langs.map((code) => {
              const l = languageOf(code);
              const n = all.filter((x) => x.lang === code).length;
              return (
                <Chip
                  key={code}
                  label={`${l?.flag ?? ''} ${l?.label ?? code} ${n}`}
                  selected={filter === code}
                  onPress={() => setLang(code)}
                />
              );
            })}
          </ScrollView>
        )}
        {error && !list.length && <Button title={t.common.retry} kind="secondary" onPress={refresh} />}
        {!loading && !error && !list.length && (
          <EmptyState
            symbol="tray"
            title={t.review.emptyTitle}
            caption={t.review.emptyCaption}
          />
        )}
        {list.map((cap) => (
          <Swipeable
            key={cap.id}
            friction={2}
            rightThreshold={48}
            overshootRight={false}
            renderRightActions={() => (
              <Pressable
                onPress={() => remove(cap.id)}
                accessibilityRole="button"
                accessibilityLabel={t.common.delete}
                style={[styles.delete, { backgroundColor: c.inverse }]}
              >
                <Text style={[styles.deleteText, { color: c.inverseText }]}>{t.common.delete}</Text>
              </Pressable>
            )}
          >
            <Item capture={cap} onChanged={refresh} />
          </Swipeable>
        ))}
        {list.length > 0 && (
          <T v="tiny" style={{ textAlign: 'center', marginTop: 4 }}>
            {t.review.swipeHint}
          </T>
        )}
      </ScrollView>
    </View>
  );
}

const CHIP: Record<Exclude<InboxState, 'done'>, string> = {
  analyzing: t.review.status.analyzing,
  stuck: t.review.status.analyzing,
  failed: t.review.status.failed,
  pending: t.review.status.pending,
  duplicate: t.review.status.saved,
  auto_saved: t.review.status.saved,
};

function Item({ capture, onChanged }: { capture: Capture; onChanged: () => void }) {
  const c = useColors();
  const toast = useToast();
  const state = inboxState(capture) as Exclude<InboxState, 'done'>;
  const [retrying, setRetrying] = useState(false);
  const pending = capture.candidates.filter((x) => x.state === 'pending').length;
  const saved = capture.candidates.filter((x) => x.state === 'saved');
  const failed = state === 'failed' || state === 'stuck';
  const source = capture.source_app && capture.source !== 'share_text' ? capture.source_app : sourceLabel(capture.source);
  // 실패해도 원문 한 줄은 그대로, 사유는 '다시 시도' 줄에
  const text = (capture.raw_text ?? (capture.image_path ? t.review.screenshotOne : '')).replace(/\s+/g, ' ');

  const retry = async () => {
    setRetrying(true);
    const err = await retryAnalysis(capture.id);
    setRetrying(false);
    if (err) toast.show(err, 'error');
    onChanged();
  };

  const open = () => router.push({ pathname: '/capture/[id]', params: { id: capture.id } });

  return (
    <Card
      onPress={state === 'analyzing' ? undefined : open}
      style={state === 'failed' ? { backgroundColor: c.bg, borderColor: c.error } : { backgroundColor: c.bg }}
    >
      <View style={styles.itemTop}>
        <T v="meta" style={{ flex: 1 }}>
          {source} · {relativeTime(capture.created_at)}
        </T>
        <Chip label={state === 'auto_saved' ? t.review.status.savedCount(saved.length) : CHIP[state]} tone={failed && state === 'failed' ? 'error' : 'default'} />
      </View>
      <T v="text" numberOfLines={1} style={state === 'analyzing' ? { color: c.hint } : undefined}>
        {text}
      </T>
      {state === 'pending' && <T v="caption">{t.review.candidates(pending)}</T>}
      {(state === 'duplicate' || state === 'auto_saved') && (
        <T v="caption">{t.review.savedSummary(saved[0]?.base_form ?? saved[0]?.expression ?? '', saved.length - 1)}</T>
      )}
      {failed && (
        <Pressable onPress={retry} disabled={retrying} hitSlop={12} accessibilityRole="button">
          <T v="caption" style={state === 'failed' ? { color: c.error, fontWeight: '700' } : undefined}>
            {retrying
              ? t.review.retrying
              : state === 'stuck'
                ? t.review.stuckRetry
                : t.review.failedRetry(errorText(capture.error).replace(/\.$/, ''))}
          </T>
        </Pressable>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 16, gap: 12, flexGrow: 1 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  delete: { width: 88, marginLeft: 8, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 14, fontWeight: '700' },
});
