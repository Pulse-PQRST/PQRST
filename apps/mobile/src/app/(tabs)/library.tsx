// F9 9-1 저장 목록 · 9-2 정렬 드롭다운
//   언어 칩(학습 언어들) → 검색(표현·뜻·문맥, 표현 일치가 맨 위) → 'N개' + 정렬 → 표현 목록(다음 복습 '내일·3일 후')
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { Chip, EmptyState, ErrorText, Icon, Input, ListItem, T, TopBar, useColors } from '@/components/ui';
import {
  dueLabel,
  fetchLibrary,
  type LibraryExpression,
  meaningsLine,
  searchLibrary,
  type SortKey,
  SORTS,
  sortLibrary,
} from '@/lib/library';
import { usePrefs } from '@/lib/prefs';
import { languageOf, learningLangs, useProfile } from '@/lib/profile';
import { errorMessage } from '@/lib/errors';

export default function Library() {
  const c = useColors();
  const { profile } = useProfile();
  const { prefs } = usePrefs();
  const langs = learningLangs(prefs.learningLangs, profile.target_lang);
  const [lang, setLang] = useState<string | null>(profile.target_lang);
  const [list, setList] = useState<LibraryExpression[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('due');
  const [menu, setMenu] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      lang
        ? fetchLibrary(lang)
            .then((l) => {
              setList(l);
              setError(null);
            })
            .catch((e) => setError(errorMessage(e)))
        : Promise.resolve(),
    [lang],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const shown = useMemo(() => {
    if (!list) return [];
    return query.trim() ? searchLibrary(list, query) : sortLibrary(list, sort);
  }, [list, query, sort]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title="저장 목록" />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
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
      >
        {langs.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {langs.map((code) => (
              <Chip
                key={code}
                label={`${languageOf(code)?.flag ?? ''} ${languageOf(code)?.label ?? code}`.trim()}
                selected={code === lang}
                onPress={() => {
                  if (code === lang) return;
                  setList(null);
                  setLang(code);
                }}
              />
            ))}
          </ScrollView>
        )}

        <Input
          value={query}
          onChangeText={setQuery}
          placeholder="표현 · 뜻 · 문맥 검색"
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
        />

        <View style={styles.bar}>
          <T v="meta" style={{ fontSize: 13, flex: 1 }}>
            {list ? `${shown.length}개` : ''}
          </T>
          {!query.trim() && (
            <Pressable
              onPress={() => setMenu((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ expanded: menu }}
              accessibilityLabel={`정렬: ${SORTS.find((s) => s.key === sort)?.label}`}
              style={styles.sortButton}
            >
              <T v="label" style={{ color: c.text }}>
                {SORTS.find((s) => s.key === sort)?.label}
              </T>
              <Icon name={menu ? 'up' : 'down'} size={20} />
            </Pressable>
          )}
          {menu && (
            <View style={[styles.menu, { backgroundColor: c.bg, borderColor: c.line }]}>
              {SORTS.map((s) => (
                <Pressable
                  key={s.key}
                  onPress={() => {
                    setSort(s.key);
                    setMenu(false);
                  }}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: s.key === sort }}
                  style={styles.menuItem}
                >
                  <T v="text" style={[{ flex: 1 }, s.key === sort && { fontWeight: '700' }]}>
                    {s.label}
                  </T>
                  {s.key === sort && <Icon name="check" size={18} />}
                </Pressable>
              ))}
            </View>
          )}
        </View>

        <View style={{ zIndex: 0 }}>
          {error && <ErrorText>{error}</ErrorText>}
          {!list && !error && <ActivityIndicator style={{ marginTop: 24 }} />}
          {list && !shown.length && (
            query.trim() ? (
              <EmptyState symbol="magnifyingglass" title="찾는 표현이 없어요" />
            ) : (
              <EmptyState
                symbol="books.vertical"
                title="아직 저장한 표현이 없어요"
                caption="다른 앱에서 공유하면 여기에 모여요"
              />
            )
          )}
          {shown.map((e, i) => (
            <ListItem
              key={e.id}
              title={e.base_form ?? e.text}
              sub={meaningsLine(e.senses)}
              meta={dueLabel(e.nextDue)}
              divider={i < shown.length - 1}
              onPress={() => router.push({ pathname: '/expression/[id]', params: { id: e.id } })}
            />
          ))}
        </View>

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32, gap: 12 },
  chips: { gap: 8 },
  bar: { flexDirection: 'row', alignItems: 'center', marginBottom: -8, zIndex: 10 },
  sortButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  menu: {
    position: 'absolute',
    top: 44,
    right: 0,
    width: 190,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 4,
    zIndex: 10,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  menuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
});
