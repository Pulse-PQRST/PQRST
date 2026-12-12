// 홈 — streak(숫자만 크게·굵게) · 국기 크게 · 검색창(앱 안에서 추가: 텍스트·사진) · '검토할 표현'(왼쪽) '학습 시작'(오른쪽)
//   버튼 활성 상태로 "검토할 게 있음/오늘 퀴즈 있음"을 보여준다 (2차 피드백 홈)
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Button, Card, Screen, Small, Sub, useColors } from '@/components/ui';
import {
  captureErrorMessage,
  charCount,
  newClientId,
  sendCaptureImage,
  sendCaptureText,
  TEXT_MAX_CHARS,
} from '@/lib/capture-client';
import { useInbox } from '@/lib/inbox';
import { languageOf, useProfile } from '@/lib/profile';
import { countDueToday } from '@/lib/quiz';
import { supabase } from '@/lib/supabase';

export default function Home() {
  const c = useColors();
  const { profile, refresh: refreshProfile } = useProfile();
  const { attentionCount, refresh: refreshInbox } = useInbox();
  const [due, setDue] = useState<number | null>(null);
  const lang = languageOf(profile.target_lang);

  useFocusEffect(
    useCallback(() => {
      refreshProfile();
      refreshInbox();
      countDueToday()
        .then(setDue)
        .catch(() => setDue(null));
    }, [refreshProfile, refreshInbox]),
  );

  return (
    <Screen>
      <View style={styles.top}>
        <Text style={styles.flag} accessibilityLabel={lang?.label}>
          {lang?.flag ?? '🌐'}
        </Text>
        <View style={styles.streak}>
          <Text style={[styles.streakNumber, { color: c.text }]}>{profile.streak_days}</Text>
          <Sub>일 연속</Sub>
        </View>
      </View>

      <QuickAdd onSent={() => refreshInbox()} />

      <View style={styles.buttons}>
        <Button
          title={attentionCount ? `검토할 표현 ${attentionCount}` : '검토할 표현'}
          kind={attentionCount ? 'primary' : 'secondary'}
          style={{ flex: 1 }}
          onPress={() => router.navigate('/review')}
        />
        <Button
          title={due ? `학습 시작 ${due}` : '학습 시작'}
          kind={due ? 'primary' : 'secondary'}
          style={{ flex: 1 }}
          disabled={due === 0}
          onPress={() => router.push('/quiz')}
        />
      </View>
      {due === 0 && <Small style={{ textAlign: 'right' }}>오늘 복습할 표현이 없어요</Small>}
    </Screen>
  );
}

/** 앱 안에서 추가 (source=in_app_*) — 같은 /capture API (plan.md §2) */
function QuickAdd({ onSent }: { onSent: () => void }) {
  const c = useColors();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const count = charCount(text);

  const jwt = async () => (await supabase.auth.getSession()).data.session?.access_token ?? '';

  const done = (ok: boolean, code?: string) => {
    setBusy(false);
    if (ok) {
      setText('');
      setMessage('보냈어요. 분석이 끝나면 검토 탭에 보여요.');
      onSent();
    } else {
      setMessage(captureErrorMessage(code ?? ''));
    }
  };

  const sendText = async () => {
    setBusy(true);
    setMessage(null);
    const r = await sendCaptureText({ kind: 'jwt', jwt: await jwt() }, { text, clientId: newClientId() });
    done(r.ok, r.ok ? undefined : r.code);
  };

  const pickImage = async () => {
    setMessage(null);
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    setBusy(true);
    const r = await sendCaptureImage(
      { kind: 'jwt', jwt: await jwt() },
      { uri: picked.assets[0].uri, clientId: newClientId() },
    );
    done(r.ok, r.ok ? undefined : r.code);
  };

  return (
    <Card>
      <View style={[styles.search, { borderColor: c.border }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="저장할 문장을 붙여넣기"
          placeholderTextColor={c.sub}
          multiline
          style={[styles.searchInput, { color: c.text }]}
        />
        <Pressable onPress={pickImage} hitSlop={10} accessibilityLabel="사진 추가" disabled={busy}>
          <Text style={[styles.photo, { color: c.accent }]}>사진</Text>
        </Pressable>
      </View>
      {count > 0 && (
        <View style={styles.sendRow}>
          <Small style={{ color: count > TEXT_MAX_CHARS ? c.danger : c.sub }}>
            {count} / {TEXT_MAX_CHARS}
          </Small>
          <Button
            title="보내기"
            onPress={sendText}
            loading={busy}
            disabled={count > TEXT_MAX_CHARS}
            style={styles.send}
          />
        </View>
      )}
      {message && <Small>{message}</Small>}
    </Card>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  flag: { fontSize: 44 },
  streak: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  streakNumber: { fontSize: 48, fontWeight: '800', fontVariant: ['tabular-nums'] },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    gap: 8,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, fontSize: 16, minHeight: 44, maxHeight: 120, paddingVertical: 10 },
  photo: { fontSize: 15, fontWeight: '600' },
  sendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  send: { minHeight: 38, paddingHorizontal: 16 },
  buttons: { flexDirection: 'row', gap: 12, marginTop: 8 },
});
