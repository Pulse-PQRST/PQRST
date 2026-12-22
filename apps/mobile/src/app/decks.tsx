// 기본 덱 고르기 — 지금 학습 언어의 레벨별 덱 (단어·숙어 30개씩). 추가하면 저장 목록에 들어가고 퀴즈가 생긴다
//   들어오는 곳: 홈(저장한 표현이 없을 때) '기본 덱으로 시작하기', 저장 목록 오른쪽 위 '기본 덱'
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, ErrorText, LoadingBlock, Page, T, TopBar, useToast } from '@/components/ui';
import { t } from '@/i18n';
import { addDeck, type Deck, fetchDecks } from '@/lib/decks';
import { errorMessage } from '@/lib/errors';
import { languageOf, levelLabel, useProfile } from '@/lib/profile';

export default function Decks() {
  const { profile, languages } = useProfile();
  const lang = profile.target_lang ?? 'en';
  const mine = languages.find((l) => l.lang === lang)?.level;
  const toast = useToast();
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchDecks(lang)
        .then(setDecks)
        .catch((e) => setError(errorMessage(e))),
    [lang],
  );
  useEffect(() => {
    load();
  }, [load]);

  const add = async (level: string) => {
    setAdding(level);
    setError(null);
    try {
      toast.show(t.decks.addedToast(await addDeck(lang, level)));
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setAdding(null);
    }
  };

  return (
    <Page top={<TopBar title={t.decks.title(languageOf(lang)?.label ?? '')} onBack={() => router.back()} />}>
      <T v="sub">{t.decks.sub}</T>
      {error && <ErrorText>{error}</ErrorText>}
      {!decks && !error && <LoadingBlock />}
      {decks?.map((d) => (
        <Card key={d.level} style={{ padding: 20, gap: 12 }}>
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T v="heading">{levelLabel(d.level)}</T>
              {d.level === mine && <T v="meta">{t.decks.myLevel}</T>}
            </View>
            <T v="sub">{`${d.preview.join(' · ')} …`}</T>
          </View>
          <Button
            title={d.have >= d.total ? t.decks.added : t.decks.add(d.total - d.have)}
            kind={d.level === mine ? 'primary' : 'secondary'}
            disabled={d.have >= d.total || (adding !== null && adding !== d.level)}
            loading={adding === d.level}
            onPress={() => add(d.level)}
          />
        </Card>
      ))}
    </Page>
  );
}
