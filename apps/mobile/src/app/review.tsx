// F5 5-1 검토 탭 목록 · 5-5 저장 후 목록(토스트)
//   항목: '출처 · 시간' + 상태 칩(분석 중… / 고르기 / 실패 / 저장됨) · 원문 · '후보 N개' 또는 '다시 시도 ›'
//   왼쪽으로 밀어 삭제 · 중복은 여기서 표시하지 않음(저장할 때 F7 안내)
//   언어 칩(12/17): '전체' + 목록에 있는 언어들 — 언어별로 볼 수 있음. 홈 숫자·탭 배지는 전체 그대로
//   분석 실패는 빨간 테두리 + 빨간 사유 글씨 (피드백 6번)
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { Card, Chip, EmptyState, ErrorText, T, TOAST_ACTION_MS, TopBar, useColors, useToast } from '@/components/ui';
import { useInbox } from '@/lib/inbox';
import { sourceLabel } from '@/lib/library';
import { LANGUAGES, languageOf } from '@/lib/profile';
import { type Capture, dismiss, errorText, type InboxState, inboxState, relativeTime, retryAnalysis } from '@/lib/review';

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
      toast.show(`저장했어요 · ${params.saved}개`);
      router.setParams({ saved: undefined });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.saved]);

  const all = captures.filter((x) => inboxState(x) !== 'done' && !hidden.includes(x.id));
  // 목록에 있는 언어만 칩으로 (학습 언어 순서가 아니라 지원 언어 순서)
  const langs = LANGUAGES.map((l) => l.code).filter((code) => all.some((x) => x.lang === code));
  const filter = lang && langs.includes(lang) ? lang : null;
  const list = filter ? all.filter((x) => x.lang === filter) : all;

  // 삭제는 바로 숨기고 3초 '되돌리기' 뒤에 서버에 반영
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const unhide = (id: string) => setHidden((h) => h.filter((x) => x !== id));
  const remove = (id: string) => {
    setHidden((h) => [...h, id]);
    timers.current[id] = setTimeout(async () => {
      delete timers.current[id];
      try {
        await dismiss(id);
      } catch {
        unhide(id);
        toast.show('삭제하지 못했어요', 'error');
      }
      refresh();
    }, TOAST_ACTION_MS + 400);
    toast.show('삭제했어요', 'success', {
      label: '되돌리기',
      onPress: () => {
        clearTimeout(timers.current[id]);
        delete timers.current[id];
        unhide(id);
      },
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar
        title="검토할 표현"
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
            <Chip label={`전체 ${all.length}`} selected={!filter} onPress={() => setLang(null)} />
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
        {!loading && !list.length && (
          <EmptyState
            symbol="tray"
            title="검토할 표현이 없어요"
            caption={'다른 앱에서 문장이나 스크린샷을 공유하면\n분석이 끝난 뒤 여기에 모여요'}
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
                accessibilityLabel="삭제"
                style={[styles.delete, { backgroundColor: c.inverse }]}
              >
                <Text style={[styles.deleteText, { color: c.inverseText }]}>삭제</Text>
              </Pressable>
            )}
          >
            <Item capture={cap} onChanged={refresh} />
          </Swipeable>
        ))}
        {list.length > 0 && (
          <T v="tiny" style={{ textAlign: 'center', marginTop: 4 }}>
            왼쪽으로 밀면 삭제할 수 있어요
          </T>
        )}
      </ScrollView>
    </View>
  );
}

const CHIP: Record<Exclude<InboxState, 'done'>, string> = {
  analyzing: '분석 중…',
  stuck: '분석 중…',
  failed: '실패',
  pending: '고르기',
  duplicate: '저장됨',
  auto_saved: '저장됨',
};

function Item({ capture, onChanged }: { capture: Capture; onChanged: () => void }) {
  const c = useColors();
  const state = inboxState(capture) as Exclude<InboxState, 'done'>;
  const [retrying, setRetrying] = useState(false);
  const pending = capture.candidates.filter((x) => x.state === 'pending').length;
  const saved = capture.candidates.filter((x) => x.state === 'saved');
  const failed = state === 'failed' || state === 'stuck';
  const source = capture.source_app && capture.source !== 'share_text' ? capture.source_app : sourceLabel(capture.source);
  // 실패해도 원문 한 줄은 그대로, 사유는 '다시 시도' 줄에
  const text = (capture.raw_text ?? (capture.image_path ? '스크린샷 1장' : '')).replace(/\s+/g, ' ');

  const retry = async () => {
    setRetrying(true);
    await retryAnalysis(capture.id);
    setRetrying(false);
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
        <Chip label={CHIP[state]} tone={failed && state === 'failed' ? 'error' : 'default'} />
      </View>
      <T v="text" numberOfLines={1} style={state === 'analyzing' ? { color: c.hint } : undefined}>
        {text}
      </T>
      {state === 'pending' && <T v="caption">후보 {pending}개</T>}
      {(state === 'duplicate' || state === 'auto_saved') && (
        <T v="caption">
          {saved[0]?.base_form ?? saved[0]?.expression}
          {saved.length > 1 ? ` 외 ${saved.length - 1}개` : ''} 저장됨
        </T>
      )}
      {failed && (
        <Pressable onPress={retry} disabled={retrying} hitSlop={12} accessibilityRole="button">
          <T v="caption" style={state === 'failed' ? { color: c.error, fontWeight: '700' } : undefined}>
            {retrying
              ? '다시 시도하는 중…'
              : state === 'stuck'
                ? '오래 걸려요 · 다시 시도 ›'
                : `${errorText(capture.error).replace(/\.$/, '')} · 다시 시도 ›`}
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
