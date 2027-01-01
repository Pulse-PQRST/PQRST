// F5 5-1 검토 탭 목록 · 5-5 저장 후 목록(토스트)
//   항목: '출처 · 시간' + 상태 칩(분석 중… / 고르기 / 실패 / 저장됨) · 원문 · '후보 N개' 또는 '다시 시도 ›'
//   왼쪽으로 밀어 삭제 · 중복은 여기서 표시하지 않음(저장할 때 F7 안내)
//   위쪽 언어 칩으로 언어별로 볼 수 있다('전체' 포함). 홈 숫자와 탭 배지는 언어와 상관없이 전체 수
//   분석 실패는 빨간 테두리와 빨간 사유 글씨
import { router, useFocusEffect, useIsFocused, useLocalSearchParams } from 'expo-router';
import { type ComponentRef, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { useDismiss } from '@/components/review/use-dismiss';
import { Text } from '@/components/Text';
import { LookingMascot } from '@/components/mascot/Mascot';
import { Button, Card, Chip, EmptyState, ErrorText, T, TopBar, useColors, useToast } from '@/components/ui';
import { t } from '@/i18n';
import { useInbox } from '@/lib/inbox';
import { captureSourceLabel } from '@/lib/library';
import { LANGUAGES, languageOf } from '@/lib/languages';
import { useProfile } from '@/lib/profile';
import { openScreen } from '@/lib/open-screen';
import { analyzingNow, errorText, type InboxCapture, type InboxState, inboxState, retryAnalysis, retryUseless } from '@/lib/review';
import { relativeTime } from '@/lib/dates';
import { useNow } from '@/lib/use-now';

export default function Review() {
  const focused = useIsFocused();
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  const params = useLocalSearchParams<{ saved?: string; lang?: string }>();
  const { captures, loading, error, refresh } = useInbox();
  const [refreshing, setRefreshing] = useState(false);
  /** [다시 시도]로 받는 중. 당겨서 새로 고침 표시까지 뜨지 않게 따로 둔다 */
  const [retrying, setRetrying] = useState(false);
  // 학습 전 안내에서 왔으면 그 언어부터
  const [lang, setLang] = useState<string | null>(params.lang ?? null);
  // 뒤쪽 언어면 칩이 줄 오른쪽 밖에 있다 → 자리가 정해질 때 보이게 민다 (저장 목록과 같다)
  const chipRow = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowWidth = useRef(0);
  const toast = useToast();
  const now = useNow();
  const { hidden, remove } = useDismiss();
  /** '삭제'가 나와 있는 줄 */
  const openedRef = useRef<SwipeableMethods>(null);
  const retry = async () => {
    setRetrying(true);
    await refresh();
    setRetrying(false);
  };

  useFocusEffect(
    useCallback(() => {
      refresh();
      return () => openedRef.current?.close(); // 다른 화면에 다녀오면 닫혀 있게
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

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar
        title={t.review.title}
        onBack={() => router.back()}
        right={
          list.length > 0 && (
            <T v="meta" maxFontSizeMultiplier={1.5} style={{ paddingHorizontal: 12, fontSize: 14 }}>
              {list.length}
            </T>
          )
        }
      />
      <FlatList
        data={list}
        keyExtractor={(cap) => cap.id}
        extraData={now}
        contentContainerStyle={styles.content}
        onScrollBeginDrag={() => openedRef.current?.close()}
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
        // 간격을 content의 gap으로 주면 화면 밖 줄을 뺄 때 자리가 어긋난다
        ItemSeparatorComponent={Gap}
        ListHeaderComponent={
          error || langs.length > 1 ? (
            <View style={styles.head}>
              {error && <ErrorText>{error}</ErrorText>}
              {langs.length > 1 && (
                <ScrollView
                  key={fontScale} // 켜 둔 채 글씨 크기를 바꾸면 높이를 다시 재지 않는다 (library.tsx와 같음)
                  ref={chipRow}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.chipRow}
                  contentContainerStyle={styles.chips}
                  onLayout={(e) => {
                    rowWidth.current = e.nativeEvent.layout.width;
                  }}
                >
                  <Chip label={t.review.allChip(all.length)} selected={!filter} onPress={() => setLang(null)} />
                  {langs.map((code) => {
                    const l = languageOf(code);
                    const n = all.filter((x) => x.lang === code).length;
                    return (
                      <View
                        key={code}
                        onLayout={(e) => {
                          const { x, width } = e.nativeEvent.layout;
                          if (code === filter) chipRow.current?.scrollTo({ x: Math.max(0, x + width - rowWidth.current), animated: false });
                        }}
                      >
                        <Chip label={`${l?.flag ?? ''} ${l?.label ?? code} ${n}`} selected={filter === code} onPress={() => setLang(code)} />
                      </View>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          error ? (
            <Button title={t.common.retry} kind="secondary" loading={retrying} onPress={retry} />
          ) : loading ? undefined : (
            <EmptyState symbol="tray" art={<LookingMascot on={focused} />} title={t.review.emptyTitle} caption={t.review.emptyCaption} />
          )
        }
        renderItem={({ item: cap }) => (
          <SwipeRow openedRef={openedRef} label={t.review.deleteLabel(titleOf(cap))} onDelete={() => remove(cap.id)}>
            <Item capture={cap} now={now} onChanged={refresh} />
          </SwipeRow>
        )}
        ListFooterComponent={
          list.length > 0 ? (
            <T v="tiny" style={{ textAlign: 'center', marginTop: 16 }}>
              {t.review.swipeHint}
            </T>
          ) : undefined
        }
      />
    </View>
  );
}

/** 왼쪽으로 밀면 '삭제'가 나오는 줄. iOS 목록처럼 한 번에 하나만 열린다 */
function SwipeRow({
  openedRef,
  label,
  onDelete,
  children,
}: {
  /** 지금 열린 줄. 모든 줄이 같이 쓴다 */
  openedRef: RefObject<SwipeableMethods | null>;
  label: string;
  onDelete: () => void;
  children: ReactNode;
}) {
  const c = useColors();
  const row = useRef<SwipeableMethods>(null);
  return (
    <Swipeable
      ref={row}
      friction={2}
      rightThreshold={48}
      overshootRight={false}
      onSwipeableOpenStartDrag={() => {
        if (openedRef.current !== row.current) openedRef.current?.close();
        openedRef.current = row.current;
      }}
      renderRightActions={() => (
        <Pressable
          onPress={() => {
            openedRef.current = null;
            onDelete();
          }}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={[styles.delete, { backgroundColor: c.inverse }]}
        >
          <Text style={[styles.deleteText, { color: c.inverseText }]}>{t.common.delete}</Text>
        </Pressable>
      )}
    >
      {children}
    </Swipeable>
  );
}

const Gap = () => <View style={{ height: 12 }} />;

const CHIP: Record<Exclude<InboxState, 'done'>, string> = {
  analyzing: t.review.status.analyzing,
  stuck: t.review.status.analyzing,
  failed: t.review.status.failed,
  pending: t.review.status.pending,
  duplicate: t.review.status.saved,
  auto_saved: t.review.status.saved,
};

/** 한 줄에 다 안 보이는 길이. 더 긴 글은 VoiceOver가 끝까지 읽지 않게 자른다 */
const TITLE_MAX = 80;

/** 글 한 줄. 사진은 읽어 낸 첫 문장으로 구분한다. 아직 못 읽었거나 실패했으면 '사진 1장' */
function titleOf(capture: InboxCapture): string {
  const read = capture.candidates.find((x) => x.context_sentence)?.context_sentence;
  const text = (capture.raw_text ?? read ?? (capture.image_path ? t.review.screenshotOne : '')).replace(/\s+/g, ' ');
  const chars = [...text];
  // 띄어 쓰는 언어는 낱말 중간에서 끊지 않는다
  return chars.length > TITLE_MAX ? `${chars.slice(0, TITLE_MAX).join('').replace(/\s\S{0,20}$/, '')}…` : text;
}

function Item({ capture, now, onChanged }: { capture: InboxCapture; now: number; onChanged: () => Promise<void> }) {
  const c = useColors();
  const toast = useToast();
  const state = inboxState(capture) as Exclude<InboxState, 'done'>;
  const [retrying, setRetrying] = useState(false);
  const hideEasy = useProfile().profile.hide_easy;
  // 열었을 때 보이는 줄 수와 같게: '쉬운 단어 가리기'가 켜져 있으면 가려질 것은 세지 않는다
  const pending = capture.candidates.filter((x) => x.state === 'pending');
  const visible = pending.filter((x) => !(hideEasy && x.is_easy && !x.recommended)).length;
  const saved = capture.candidates.filter((x) => x.state === 'saved');
  /** 저장했던 것을 모두 지운 글 */
  const removed = (state === 'duplicate' || state === 'auto_saved') && !saved.length;
  const failed = state === 'failed' || state === 'stuck';
  const canRetry = state === 'stuck' || !retryUseless(capture, now);
  const reason = errorText(capture, now).replace(/\.$/, '');
  const source = captureSourceLabel(capture);
  // 실패해도 원문 한 줄은 그대로, 사유는 '다시 시도' 줄에
  const text = titleOf(capture);

  const retry = async () => {
    setRetrying(true);
    const err = await retryAnalysis(capture.id);
    const shown = err ? toast.show(err, 'error') : null;
    const reached = shown !== null && analyzingNow(capture.id).then((yes) => yes && toast.hide(shown));
    await Promise.all([reached, onChanged()]); // 새 상태를 받기 전에 풀면 끝난 글에 '다시 시도'가 잠깐 보인다
    setRetrying(false);
  };

  const open = () => openScreen({ pathname: '/capture/[id]', params: { id: capture.id } });

  return (
    <Card
      onPress={state === 'analyzing' ? undefined : open}
      style={state === 'failed' ? { backgroundColor: c.bg, borderColor: c.error } : { backgroundColor: c.bg }}
    >
      <View style={styles.itemTop}>
        <T v="meta" style={{ flex: 1 }}>
          {source} · {relativeTime(capture.created_at, now)}
        </T>
        <Chip label={state === 'auto_saved' && saved.length ? t.review.status.savedCount(saved.length) : removed ? t.review.status.removed : CHIP[state]} tone={state === 'failed' ? 'error' : 'default'} />
      </View>
      <T v="text" numberOfLines={1} style={state === 'analyzing' ? { color: c.hint } : undefined}>
        {text}
      </T>
      {state === 'pending' && <T v="caption">{visible ? t.review.candidates(visible) : t.review.onlyEasy(pending.length)}</T>}
      {(state === 'duplicate' || state === 'auto_saved') && (
        <T v="caption">{removed ? t.capture.autoSaved.removed : t.review.savedSummary(saved[0].base_form ?? saved[0].expression, saved.length - 1)}</T>
      )}
      {failed && !canRetry && (
        <T v="caption" style={{ color: c.error, fontWeight: '700' }}>
          {reason}
        </T>
      )}
      {failed && canRetry && (
        <Pressable onPress={retry} disabled={retrying} hitSlop={12} accessibilityRole="button">
          <T v="caption" style={state === 'failed' ? { color: c.error, fontWeight: '700' } : undefined}>
            {retrying ? t.review.retrying : state === 'stuck' ? t.review.stuckRetry : t.review.failedRetry(reason)}
          </T>
        </Pressable>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingTop: 16, flexGrow: 1 },
  head: { gap: 12, marginBottom: 12 },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // 가로 ScrollView는 남는 높이를 다 차지한다 → 글이 적으면 칩과 목록 사이가 벌어진다
  chipRow: { flexGrow: 0 },
  chips: { flexDirection: 'row', gap: 8, paddingBottom: 4 },
  delete: { width: 88, marginLeft: 8, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 14, fontWeight: '700' },
});
