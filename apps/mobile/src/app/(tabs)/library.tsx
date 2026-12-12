// F9 저장 목록 — 9-1 필터(검은 배경 + 흰 글자) · 9-2 개수와 정렬 분리, 정렬은 위로 · 9-3 "N번 저장함" (상태 라벨 없음)
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';

import { Body, Center, Chevron, Chip, Row, Small, Sub, Title, useColors } from '@/components/ui';
import {
  fetchLibrary,
  isPhrase,
  type LibraryExpression,
  savedCount,
  SORT_LABELS,
  type SortKey,
  sortLibrary,
} from '@/lib/library';
import { useProfile } from '@/lib/profile';

type Filter = 'all' | 'word' | 'phrase';
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'word', label: '단어' },
  { key: 'phrase', label: '표현' },
];

export default function Library() {
  const c = useColors();
  const { profile } = useProfile();
  const [list, setList] = useState<LibraryExpression[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<SortKey>('recent');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!profile.target_lang) return;
    try {
      setList(await fetchLibrary(profile.target_lang));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [profile.target_lang]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const shown = useMemo(() => {
    const f = (list ?? []).filter((e) => (filter === 'all' ? true : filter === 'phrase' ? isPhrase(e) : !isPhrase(e)));
    return sortLibrary(f, sort);
  }, [list, filter, sort]);

  const pickSort = () => {
    const keys = Object.keys(SORT_LABELS) as SortKey[];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [...keys.map((k) => SORT_LABELS[k]), '취소'], cancelButtonIndex: keys.length },
        (i) => i < keys.length && setSort(keys[i]),
      );
    } else {
      setSort(keys[(keys.indexOf(sort) + 1) % keys.length]);
    }
  };

  return (
    <FlatList
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.list}
      data={shown}
      keyExtractor={(e) => e.id}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <Title>저장 목록</Title>
          <View style={styles.headerRow}>
            <View style={styles.chips}>
              {FILTERS.map((f) => (
                <Chip key={f.key} label={f.label} selected={filter === f.key} onPress={() => setFilter(f.key)} />
              ))}
            </View>
            <Pressable onPress={pickSort} hitSlop={8} accessibilityRole="button">
              <Small style={{ color: c.accent }}>{SORT_LABELS[sort]} ▾</Small>
            </Pressable>
          </View>
          <Small>표현 {shown.length}개</Small>
        </View>
      }
      ListEmptyComponent={
        list === null && !error ? (
          <ActivityIndicator style={{ marginTop: 40 }} />
        ) : (
          <Center>
            <Sub>{error ?? '아직 저장한 표현이 없어요.'}</Sub>
          </Center>
        )
      }
      renderItem={({ item }) => {
        const article = item.senses.find((s) => s.article)?.article;
        return (
          <Row onPress={() => router.push(`/expression/${item.id}`)} right={<Chevron />}>
            <Body style={{ fontWeight: '600' }}>
              {article ? `${article} ` : ''}
              {item.base_form ?? item.text}
            </Body>
            <Sub numberOfLines={1}>{item.senses.map((s) => s.meaning).join(' · ')}</Sub>
            <Small>{savedCount(item)}번 저장함</Small>
          </Row>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 20, gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chips: { flexDirection: 'row', gap: 8 },
});
