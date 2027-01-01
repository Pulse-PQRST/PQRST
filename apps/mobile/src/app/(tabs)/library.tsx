// F9 9-1 저장 목록 · 9-2 정렬 드롭다운
//   언어 칩(학습 언어들) → 검색(표현·뜻·문맥, 표현 일치가 맨 위) → 태그 칩(이 언어의 표현에 붙은 것만, 하나씩) → 카드 연습 → 'N개' + 정렬 → 표현 목록(다음 복습 '내일·3일 후')
import { type Href, useFocusEffect, useIsFocused } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, FlatList, Keyboard, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { LookingMascot } from '@/components/mascot/Mascot';
import { Button, Chip, EmptyState, ErrorText, Icon, Input, ListItem, LoadingBlock, T, TopBar, useColors, useTabToastInset } from '@/components/ui';
import { fetchLibrary, type LibraryExpression, meaningsLine, searchLibrary, type SortKey, SORTS, sortLibrary } from '@/lib/library';
import { applyChange, useLibraryChanges } from '@/lib/library-changes';
import { dueLabel } from '@/lib/dates';
import { useProfile } from '@/lib/profile';
import { languageOf, learningLangs } from '@/lib/languages';
import { errorMessage } from '@/lib/errors';
import { onNewDay } from '@/lib/new-day';
import { openScreen } from '@/lib/open-screen';
import { type Tag, tagLabel } from '@/lib/tags';
import { useReconnected } from '@/lib/use-connection';
import { useFreshProfile } from '@/lib/use-fresh-profile';
import { t } from '@/i18n';
import { a11yState } from '@/lib/a11y';

export default function Library() {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  useTabToastInset();
  const { profile, languages } = useProfile();
  useFreshProfile();
  const langs = learningLangs(languages, profile.target_lang);
  const [lang, setLang] = useState<string | null>(profile.target_lang);
  const [list, setList] = useState<LibraryExpression[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortKey>('due');
  const [tag, setTag] = useState<string | null>(null);
  // 정렬 메뉴 — 바깥을 누르면 닫히게 투명 Modal 위에 버튼 아래 위치로 띄움
  const [menu, setMenu] = useState<{ top: number } | null>(null);
  const sortRef = useRef<ComponentRef<typeof View>>(null);
  const [refreshing, setRefreshing] = useState(false);

  // 홈 우상단에서 학습 언어를 바꾸면 이 탭도 그 언어로. 탭 안 칩은 이 화면만 바꿈 (렌더 중에 이전 값과 비교해 맞춤)
  // 검색어와 태그는 비운다. 남아 있으면 다른 언어의 검색어 때문에 목록이 빈 것처럼 보인다
  const [followed, setFollowed] = useState(profile.target_lang);
  if (profile.target_lang !== followed) {
    setFollowed(profile.target_lang);
    if (profile.target_lang && profile.target_lang !== lang) {
      setLang(profile.target_lang);
      setList(null);
      setError(null);
      setQuery('');
      setTag(null);
    }
  }
  // 보던 언어를 설정에서 뺐으면 지금 언어로 (칩이 사라져 바꿀 수 없다)
  if (lang && profile.target_lang && !langs.includes(lang)) {
    setLang(profile.target_lang);
    setList(null);
    setError(null);
    setQuery('');
    setTag(null);
  }

  // 언어가 많으면 지금 언어의 칩이 줄 오른쪽 밖에 있다 → 홈에서 언어를 바꾸거나 칩 자리가 정해질 때 보이게 민다
  const chipRow = useRef<ComponentRef<typeof ScrollView>>(null);
  const rowWidth = useRef(0);
  const chipEnds = useRef<Record<string, number>>({});
  const showChip = useCallback((code: string | null) => {
    const end = code ? chipEnds.current[code] : undefined;
    if (end && rowWidth.current) chipRow.current?.scrollTo({ x: Math.max(0, end - rowWidth.current), animated: false });
  }, []);
  useEffect(() => showChip(profile.target_lang), [profile.target_lang, showChip]);

  // 메뉴를 열거나 다른 화면으로 갈 때 키보드를 닫는다. 안 닫으면 돌아왔을 때 다시 올라와 목록과 탭 막대를 가린다
  const openMenu = () => {
    Keyboard.dismiss();
    sortRef.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      setMenu({ top: y + h });
    });
  };
  const open = (href: Href) => {
    Keyboard.dismiss();
    openScreen(href);
  };

  // 언어를 빨리 바꾸면 먼저 부른 응답이 늦게 올 수 있다 → 마지막에 부른 것만 쓴다
  const latest = useRef(0);
  const load = useCallback(async () => {
    const n = ++latest.current;
    if (!lang) return;
    try {
      const l = await fetchLibrary(lang);
      if (n !== latest.current) return;
      setList(l);
      setError(null);
    } catch (e) {
      if (n === latest.current) setError(errorMessage(e));
    }
  }, [lang]);
  useReconnected(load);
  const retry = () => {
    setError(null);
    load();
  };
  useLibraryChanges((x) => {
    setList((l) => applyChange(l, x));
    if ('edited' in x) load(); // 돌아왔을 때 옛 뜻이 보이지 않게 미리
  });

  // 다른 앱에서 공유하고 돌아오면 자동 저장된 것이 있을 수 있다 → 앱으로 돌아올 때도 새로 불러온다
  useFocusEffect(
    useCallback(() => {
      load();
      const sub = AppState.addEventListener('change', (s) => s === 'active' && load());
      const newDay = onNewDay(load);
      return () => {
        sub.remove();
        newDay();
      };
    }, [load]),
  );

  // 표현에 하나라도 붙은 태그만. 많이 붙은 순서
  const tags = useMemo(() => {
    const count = new Map<string, { tag: Tag; n: number }>();
    for (const x of (list ?? []).flatMap((e) => e.tags)) count.set(x.id, { tag: x, n: (count.get(x.id)?.n ?? 0) + 1 });
    return [...count.values()].sort((a, b) => b.n - a.n).map((x) => x.tag);
  }, [list]);
  // 고른 태그가 이 언어에 없거나 지워졌으면 전체를 보여 준다
  const activeTag = tags.some((x) => x.id === tag) ? tag : null;

  const shown = useMemo(() => {
    if (!list) return [];
    const tagged = activeTag ? list.filter((e) => e.tags.some((x) => x.id === activeTag)) : list;
    return query.trim() ? searchLibrary(tagged, query) : sortLibrary(tagged, sort);
  }, [list, query, sort, activeTag]);
  /** 고른 태그 때문에 가려진 검색 결과 수. 알려 주지 않으면 저장하지 않은 표현처럼 보인다 */
  const picked = tags.find((x) => x.id === activeTag);
  const outside = list && picked && query.trim() && !shown.length ? searchLibrary(list, query).length : 0;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar title={t.library.title} right={{ label: t.decks.link, onPress: () => open({ pathname: '/decks', params: lang ? { lang } : {} }) }} />
      <FlatList
        data={shown}
        keyExtractor={(e) => e.id}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic" // 탭 막대 아래 inset (ui.tsx Page 참고)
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
        ListHeaderComponent={
          <View style={styles.head}>
            {langs.length > 1 && (
              <ScrollView
                key={`lang${fontScale}`} // 켜 둔 채 iOS 글씨 크기를 바꾸면 가로 ScrollView가 높이를 다시 재지 않아 글자가 잘린다
                ref={chipRow}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
                keyboardShouldPersistTaps="handled"
                onLayout={(e) => {
                  rowWidth.current = e.nativeEvent.layout.width;
                }}
              >
                {langs.map((code) => (
                  <View
                    key={code}
                    onLayout={(e) => {
                      chipEnds.current[code] = e.nativeEvent.layout.x + e.nativeEvent.layout.width;
                      if (code === lang) showChip(code);
                    }}
                  >
                    <Chip
                      label={`${languageOf(code)?.flag ?? ''} ${languageOf(code)?.label ?? code}`.trim()}
                      selected={code === lang}
                      onPress={() => {
                        if (code === lang) return;
                        setList(null);
                        setError(null);
                        setLang(code);
                      }}
                    />
                  </View>
                ))}
              </ScrollView>
            )}

            <Input
              value={query}
              onChangeText={setQuery}
              placeholder={t.library.searchPlaceholder}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="always"
              returnKeyType="search"
            />

            {tags.length > 0 && (
              <ScrollView key={`tag${fontScale}`} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
                {tags.map((x) => (
                  <Chip key={x.id} label={tagLabel(x)} selected={x.id === activeTag} onPress={() => setTag(x.id === activeTag ? null : x.id)} />
                ))}
              </ScrollView>
            )}

            {!!list?.length && lang && !query.trim() && (
              <Button
                title={picked ? t.practice.startTag(tagLabel(picked)) : t.practice.start}
                onPress={() => open({ pathname: '/practice', params: activeTag ? { lang, tag: activeTag } : { lang } })}
              />
            )}

            <View style={styles.bar}>
              <T v="meta" maxFontSizeMultiplier={1.5} style={{ fontSize: 13, flex: 1 }}>
                {list ? t.common.count(shown.length) : ''}
              </T>
              {!query.trim() && (
                <Pressable
                  ref={sortRef}
                  onPress={openMenu}
                  accessibilityRole="button"
                  {...a11yState({ expanded: !!menu })}
                  accessibilityLabel={t.library.sortLabel(SORTS.find((s) => s.key === sort)?.label ?? '')}
                  style={styles.sortButton}
                >
                  <T v="label" maxFontSizeMultiplier={1.5} style={{ color: c.text }}>
                    {SORTS.find((s) => s.key === sort)?.label}
                  </T>
                  <Icon name={menu ? 'up' : 'down'} size={20} />
                </Pressable>
              )}
            </View>
            {error && <ErrorText>{error}</ErrorText>}
          </View>
        }
        ListEmptyComponent={
          !list ? (
            error ? (
              <Button title={t.common.retry} kind="secondary" style={{ marginTop: 12 }} onPress={retry} />
            ) : (
              <LoadingBlock />
            )
          ) : picked && outside > 0 ? (
            <EmptyState symbol="magnifyingglass" title={t.library.noMatchInTag(tagLabel(picked), outside)} />
          ) : query.trim() ? (
            <EmptyState symbol="magnifyingglass" title={t.library.noMatch} />
          ) : (
            <EmptyState symbol="books.vertical" art={<LookingMascot on={focused} />} title={t.library.emptyTitle} caption={t.library.emptyCaption} />
          )
        }
        renderItem={({ item: e, index }) => (
          <ListItem
            title={e.base_form ?? e.text}
            sub={meaningsLine(e.senses)}
            meta={dueLabel(e.nextDue)}
            divider={index < shown.length - 1}
            onPress={() => open({ pathname: '/expression/[id]', params: { id: e.id } })}
          />
        )}
      />
      <Modal visible={!!menu} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenu(null)} accessibilityRole="button" accessibilityLabel={t.library.closeSortMenu} />
        {menu && (
          <View style={[styles.menu, { top: menu.top, backgroundColor: c.bg, borderColor: c.line }]}>
            {SORTS.map((s) => (
              <Pressable
                key={s.key}
                onPress={() => {
                  setSort(s.key);
                  setMenu(null);
                }}
                accessibilityRole="button" // menuitem은 iOS가 영어로 읽는다 (lib/a11y.ts)
                accessibilityState={{ selected: s.key === sort }}
                style={styles.menuItem}
              >
                {/* 더 커지면 메뉴가 화면 아래로 넘쳐 뒤의 것을 고를 수 없다 */}
                <T v="text" maxFontSizeMultiplier={1.5} style={[{ flex: 1 }, s.key === sort && { fontWeight: '700' }]}>
                  {s.label}
                </T>
                {s.key === sort && <Icon name="check" size={18} />}
              </Pressable>
            ))}
          </View>
        )}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 },
  head: { gap: 12 },
  chips: { gap: 8 },
  // 검색하면 정렬 버튼이 사라진다. 줄 높이는 그대로 둬서 목록이 튀지 않게
  bar: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  sortButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  menu: {
    position: 'absolute',
    right: 20,
    width: 220,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 4,
  },
  menuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 },
});
