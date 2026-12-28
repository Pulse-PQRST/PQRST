// 기본 덱 추가 — 저장 목록에서 고른 언어(?lang), 없으면 지금 학습 언어. 온보딩처럼 난이도와 주제를 뱃지로 고르고 버튼 하나로 추가한다
//   아직 없는 표현만 한 번에 30개까지. 추가하면 저장 목록에 들어가고 퀴즈가 생긴다
//   들어오는 곳: 홈 '기본 덱으로 시작하기'(저장한 표현이 없을 때)·'기본 덱 추가하기'(더 풀 카드가 없을 때), 저장 목록 오른쪽 위 '기본 덱'
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Chip, ErrorText, LoadingBlock, Page, T, TopBar, useToast } from '@/components/ui';
import { t } from '@/i18n';
import { addDeck, DECK_SIZE, fetchTopicDecks, type Topic, type TopicDeck, TOPICS } from '@/lib/decks';
import { errorMessage } from '@/lib/errors';
import { libraryChanged } from '@/lib/library-changes';
import { resyncNotifications } from '@/lib/notifications';
import { useProfile } from '@/lib/profile';
import { languageOf, LEVELS } from '@/lib/languages';
import { useReconnected } from '@/lib/use-connection';

/** 이 레벨의 덱에서 이미 가진 표현 수 */
const owned = (decks: TopicDeck[]) => decks.reduce((n, d) => n + d.have, 0);

export default function Decks() {
  const { profile, languages } = useProfile();
  const params = useLocalSearchParams<{ lang?: string }>();
  const lang = params.lang ?? profile.target_lang ?? 'en';
  const mine = languages.find((l) => l.lang === lang)?.level ?? 'A1';
  const toast = useToast();
  // 덱은 B2까지 있다. C1·C2로 올라간 사람은 가장 높은 덱부터
  const [level, setLevel] = useState(LEVELS.some((l) => l.code === mine) ? mine : 'B2');
  const [decks, setDecks] = useState<TopicDeck[] | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 레벨을 빨리 바꾸면 먼저 부른 응답이 늦게 올 수 있다 → 마지막에 부른 것만 쓴다
  const latest = useRef(0);
  /** 추가했는데 응답을 못 받은 레벨과 그전에 가지고 있던 수 */
  const unsure = useRef<{ key: string; before: number } | null>(null);

  const load = useCallback(() => {
    const n = ++latest.current;
    return fetchTopicDecks(lang, level)
      .then((r) => n === latest.current && setDecks(r))
      .catch((e) => {
        if (n !== latest.current) return;
        // 추가한 뒤 새로 받지 못한 것일 수 있다. 옛 목록을 두면 오류를 보고 추가 버튼을 또 눌러 30개가 더 들어간다
        setDecks(null);
        setError(errorMessage(e));
      });
  }, [lang, level]);
  useEffect(() => {
    load();
  }, [load]);

  const retry = () => {
    setError(null);
    load();
  };
  useReconnected(() => {
    if (!decks) retry();
  });

  const pickLevel = (code: string) => {
    if (code === level) return;
    unsure.current = null; // 돌아오면 목록을 새로 받아 가진 수가 맞다
    setDecks(null);
    setError(null);
    setLevel(code);
  };

  const toggleTopic = (topic: Topic) =>
    setTopics((x) => (x.includes(topic) ? x.filter((y) => y !== topic) : [...x, topic]));

  // 고른 덱(없으면 모든 덱)에서 아직 없는 표현 수
  const left = decks
    ?.filter((d) => !topics.length || topics.includes(d.topic))
    .reduce((n, d) => n + d.total - d.have, 0);
  const allAdded = left === 0;
  const note = topics.length
    ? allAdded ? t.decks.pickedAllAdded : t.decks.picked
    : allAdded ? t.decks.noneAllAdded : t.decks.none;

  /** 응답을 못 받은 추가가 서버에는 들어갔는지. 들어갔으면 알리고 true */
  const landed = async (before: number) => {
    const now = await fetchTopicDecks(lang, level);
    setDecks(now);
    const added = owned(now) - before;
    if (added <= 0) return false;
    libraryChanged({ added: true });
    toast.show(t.decks.addedToast(added));
    resyncNotifications();
    return true;
  };

  const add = async () => {
    if (!decks) return;
    setAdding(true);
    setError(null);
    const key = `${lang} ${level}`;
    const lost = unsure.current?.key === key ? unsure.current.before : null;
    try {
      // 앞의 추가가 됐는지 모르면 먼저 확인한다. 그냥 다시 부르면 다음 30개가 더 들어간다
      if (lost !== null && (await landed(lost))) {
        unsure.current = null;
        return;
      }
      const before = lost ?? owned(decks);
      try {
        const n = await addDeck(lang, level, topics, true);
        unsure.current = null;
        toast.show(t.decks.addedToast(n));
        resyncNotifications();
      } catch (e) {
        unsure.current = { key, before };
        if (!(await landed(before).catch(() => false))) throw e;
        unsure.current = null;
        return;
      }
      await load();
    } catch (e) {
      setError(errorMessage(e, t.decks.addFailed));
    } finally {
      setAdding(false);
    }
  };

  return (
    <Page
      top={<TopBar title={t.decks.title(languageOf(lang)?.label ?? '')} onBack={() => router.back()} />}
      footer={
        left !== undefined && (
          <Button title={allAdded ? t.decks.added : t.decks.add(Math.min(left, DECK_SIZE))} disabled={allAdded} loading={adding} onPress={add} />
        )
      }
    >
      <T v="sub">{t.decks.sub}</T>
      <View style={styles.section}>
        <T v="heading">{t.decks.level}</T>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {LEVELS.map((l) => (
            <Chip key={l.code} label={l.label} selected={l.code === level} onPress={adding ? undefined : () => pickLevel(l.code)} />
          ))}
        </View>
      </View>
      <View style={styles.section}>
        <T v="heading">{t.decks.topic}</T>
        <View style={styles.chips}>
          {TOPICS.map((topic) => (
            <Chip
              key={topic}
              label={t.tags.names[topic]}
              selected={topics.includes(topic)}
              onPress={adding ? undefined : () => toggleTopic(topic)}
            />
          ))}
        </View>
        {decks && <T v="sub">{note}</T>}
      </View>
      {error && <ErrorText>{error}</ErrorText>}
      {!decks && error && <Button title={t.common.retry} kind="secondary" onPress={retry} />}
      {!decks && !error && <LoadingBlock />}
    </Page>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
