// 홈 (Figma F0 '홈') — 로고 + 학습 언어 칩 · streak 카드 · 오늘의 퀴즈 카드(학습 시작 / 검토할 표현)
//   · 앱에서 바로 저장(입력창 + 사진) · 최근 저장
//   입력창: Figma는 F4 '궁금한 표현 바로 물어보기'지만 F4는 범위 밖이라 같은 자리에서 '앱 안에서 추가'(/capture) — docs/questions.md
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  Card,
  EmptyState,
  ErrorText,
  Icon,
  IconButton,
  Input,
  ListItem,
  Logo,
  Page,
  Radio,
  Sheet,
  Skeleton,
  T,
  useColors,
  useToast,
} from '@/components/ui';
import {
  captureErrorMessage,
  charCount,
  newClientId,
  sendCaptureImage,
  sendCaptureText,
  TEXT_MAX_CHARS,
} from '@/lib/capture-client';
import { useInbox } from '@/lib/inbox';
import { dueLabel, fetchRecent, type LibraryExpression, meaningsLine, RECENT_LIMIT } from '@/lib/library';
import { useLevelNotice } from '@/lib/level-notice';
import { usePrefs } from '@/lib/prefs';
import { languageOf, learningLangs, useProfile } from '@/lib/profile';
import { fetchTodayQuiz, localDate } from '@/lib/quiz';
import { SaveGuide } from '@/components/SaveGuide';
import { supabase } from '@/lib/supabase';

interface QuizCount {
  total: number;
  review: number;
  fresh: number;
}

export default function Home() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { profile, refresh: refreshProfile, update } = useProfile();
  const { prefs } = usePrefs();
  const { attentionCount, refresh: refreshInbox } = useInbox();
  const [quiz, setQuiz] = useState<QuizCount | null>(null);
  const [recent, setRecent] = useState<LibraryExpression[] | null>(null);
  const [langSheet, setLangSheet] = useState(false);
  const [guideSheet, setGuideSheet] = useState(false);
  const toast = useToast();
  useLevelNotice(); // 적응형 레벨이 바뀌었으면 토스트 한 번 (§12-I ②)
  const lang = languageOf(profile.target_lang);
  const langs = learningLangs(prefs.learningLangs, profile.target_lang);

  const load = useCallback(() => {
    refreshProfile();
    refreshInbox();
    fetchTodayQuiz(prefs.quizSize)
      .then((items) => {
        const fresh = items.filter((i) => i.card_state === 0).length;
        setQuiz({ total: items.length, fresh, review: items.length - fresh });
      })
      .catch(() => setQuiz(null));
    if (profile.target_lang)
      fetchRecent(profile.target_lang)
        .then(setRecent)
        .catch(() => setRecent([]));
  }, [refreshProfile, refreshInbox, prefs.quizSize, profile.target_lang]);

  // 온보딩을 마치고 탭으로 바뀐 직후엔 홈이 포커스 이벤트를 못 받아 첫 불러오기가 안 됐음(12/14 시뮬레이터: 탭을 옮겨야 숫자가 뜸).
  // 포커스 때 불러오고, 마운트 때 아직 한 번도 안 불렀으면 한 번 더 — 보통은 포커스 effect가 먼저 돌아서 두 번 부르지 않음
  const loadedOnce = useRef(false);
  const loadOnFocus = useCallback(() => {
    loadedOnce.current = true;
    load();
  }, [load]);
  useFocusEffect(loadOnFocus);
  useEffect(() => {
    if (!loadedOnce.current) loadOnFocus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const studiedToday = profile.last_study_date === localDate();
  // 저장한 표현이 하나도 없는 처음 쓰는 사람 — '오늘은 쉬어요' 대신 저장부터 안내 (UI 검토 12/13)
  const firstTime = recent !== null && recent.length === 0 && !studiedToday;

  return (
    // 덩어리(연속·오늘의 퀴즈 / 앱에서 바로 저장 / 최근 저장) 사이는 32 — 16이면 구분이 잘 안 됐음 (12/15 실기기)
    <Page
      inTab
      contentStyle={{ gap: 32 }}
      top={
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <Logo />
          <Pressable
            onPress={() => setLangSheet(true)}
            accessibilityRole="button"
            accessibilityLabel={`학습 언어 ${lang?.label ?? ''} 바꾸기`}
            style={[styles.langButton, { borderColor: c.line }]}
          >
            <T v="meta" style={{ color: c.text, fontWeight: '700' }}>
              {lang ? `${lang.flag} ${lang.short}` : '—'}
            </T>
            <Icon name="down" size={16} />
          </Pressable>
        </View>
      }
    >
      <View style={{ gap: 16 }}>
        {/* streak */}
        <Card tone="fill" style={styles.streak}>
          <View style={{ flex: 1, gap: 4 }}>
            <T v="title">연속 {profile.streak_days}일</T>
            <T v="sub">{studiedToday ? '오늘 학습 완료!' : '오늘도 이어가요'}</T>
          </View>
        </Card>

        {/* 오늘의 퀴즈 */}
        <Card style={{ padding: 20, gap: 4 }}>
          <T v="meta" style={{ fontSize: 13 }}>
            오늘의 퀴즈
          </T>
          {/* 로딩·숫자·빈 상태가 같은 두 줄 틀 — 언어를 바꿀 때 블럭 높이가 안 바뀌어 아래가 안 움직임 (plan.md §12-A #21) */}
          <View style={styles.quizLines}>
            {quiz === null ? (
              // 결과(숫자 / '오늘은 쉬어요')를 미리 단정하지 않는 회색 막대 두 줄 — 줄 높이는 그대로 (#25)
              <View style={{ gap: 4 }} accessibilityLabel="불러오는 중">
                <View style={styles.skeletonLine34}>
                  <Skeleton width={96} height={24} />
                </View>
                <View style={styles.skeletonLine19}>
                  <Skeleton width={150} height={14} />
                </View>
              </View>
            ) : quiz.total ? (
              <>
                <T style={styles.bigNumber}>{quiz.total}문제</T>
                <T v="text" style={{ color: c.sub }}>
                  복습 {quiz.review} · 새 카드 {quiz.fresh}
                </T>
              </>
            ) : firstTime ? (
              <>
                <T v="title" style={styles.quizEmptyTitle}>
                  표현을 저장하면 퀴즈가 생겨요
                </T>
                <Pressable onPress={() => setGuideSheet(true)} accessibilityRole="button" hitSlop={8}>
                  <T v="text" style={{ color: c.text, textDecorationLine: 'underline' }}>
                    저장하는 법 보기
                  </T>
                </Pressable>
              </>
            ) : (
              <>
                <T v="title" style={styles.quizEmptyTitle}>
                  {studiedToday ? '오늘 퀴즈 끝!' : '오늘은 쉬어요'}
                </T>
                <T v="text" style={{ color: c.sub }}>
                  복습할 표현이 생기면 여기에 보여요
                </T>
              </>
            )}
          </View>
          <View style={{ gap: 8, marginTop: 16 }}>
            <Button title="학습 시작" disabled={!quiz?.total} onPress={() => router.push('/quiz')} />
            <Button
              title={attentionCount ? `검토할 표현 ${attentionCount} ●` : '검토할 표현'}
              kind="secondary"
              onPress={() => router.push('/review')}
            />
          </View>
        </Card>
      </View>

      {/* 앱에서 바로 저장 */}
      <QuickAdd
        onSent={() => {
          toast.show('보냈어요');
          refreshInbox();
        }}
      />

      {/* 최근 저장 */}
      <View style={{ gap: 8 }}>
        <T v="item">최근 저장</T>
        {recent === null ? (
          <ActivityIndicator style={{ alignSelf: 'flex-start', marginTop: 8 }} />
        ) : recent.length ? (
          <>
            {recent.map((e, i) => (
              <ListItem
                key={e.id}
                title={e.base_form ?? e.text}
                sub={meaningsLine(e.senses)}
                meta={dueLabel(e.nextDue)}
                divider={i < recent.length - 1}
                onPress={() => router.push({ pathname: '/expression/[id]', params: { id: e.id } })}
              />
            ))}
            {/* 5개가 꽉 차면 더 있을 수 있음 → 저장 목록 탭으로 (plan.md §12-A #11) */}
            {recent.length >= RECENT_LIMIT && (
              <Pressable
                onPress={() => router.navigate('/library')}
                accessibilityRole="link"
                hitSlop={8}
                style={styles.seeAll}
              >
                <T v="meta" style={{ color: c.sub, fontSize: 14 }}>
                  전체 보기 →
                </T>
              </Pressable>
            )}
          </>
        ) : (
          <EmptyState compact symbol="books.vertical" title="아직 저장한 표현이 없어요" caption="다른 앱에서 문장을 공유하면 여기에 쌓여요" />
        )}
      </View>

      <Sheet visible={langSheet} onClose={() => setLangSheet(false)} title="학습 언어">
        <View>
          {langs.map((code, i) => {
            const l = languageOf(code);
            return (
              <ListItem
                key={code}
                title={l ? `${l.flag}  ${l.label}` : code}
                sub={l?.native}
                divider={i < langs.length - 1}
                selected={code === profile.target_lang}
                right={<Radio selected={code === profile.target_lang} />}
                onPress={async () => {
                  setLangSheet(false);
                  if (code !== profile.target_lang) {
                    setRecent(null);
                    setQuiz(null);
                    await update({ target_lang: code });
                  }
                }}
              />
            );
          })}
        </View>
        <T v="caption">학습 언어 추가·삭제는 설정에서 할 수 있어요</T>
      </Sheet>

      <Sheet visible={guideSheet} onClose={() => setGuideSheet(false)} title="이렇게 저장해요">
        <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: 12 }}>
          <SaveGuide />
        </ScrollView>
      </Sheet>
    </Page>
  );
}

/** 앱 안에서 추가 (source=in_app_*) — 같은 /capture API (plan.md §2) */
function QuickAdd({ onSent }: { onSent: () => void }) {
  const c = useColors();
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null); // 고른 사진 — 보내기 버튼으로 보냄 (UI 검토 12/13)
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = charCount(text);
  const over = count > TEXT_MAX_CHARS;

  const jwt = async () => (await supabase.auth.getSession()).data.session?.access_token ?? '';

  const done = (ok: boolean, code?: string) => {
    setBusy(false);
    if (ok) {
      setText('');
      setImage(null);
      onSent();
    } else setError(captureErrorMessage(code ?? ''));
  };

  const sendText = async () => {
    if (image) return sendImage(image);
    if (!count || over) return;
    setBusy(true);
    setError(null);
    const r = await sendCaptureText({ kind: 'jwt', jwt: await jwt() }, { text, clientId: newClientId() });
    done(r.ok, r.ok ? undefined : r.code);
  };

  const pickImage = async () => {
    setError(null);
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    setImage(picked.assets[0].uri);
  };

  const sendImage = async (uri: string) => {
    setBusy(true);
    setError(null);
    const r = await sendCaptureImage({ kind: 'jwt', jwt: await jwt() }, { uri, clientId: newClientId() });
    done(r.ok, r.ok ? undefined : r.code);
  };

  const canSend = image ? !busy : !!count && !over && !busy;

  return (
    <View style={{ gap: 12 }}>
      <T v="item">앱에서 바로 저장</T>
      {image && (
        <View style={styles.thumbRow}>
          <View>
            <Image source={{ uri: image }} style={[styles.thumb, { backgroundColor: c.fill }]} contentFit="cover" accessibilityLabel="고른 사진" />
            <Pressable
              onPress={() => setImage(null)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="사진 빼기"
              hitSlop={8}
              style={[styles.thumbClose, { backgroundColor: c.inverse }]}
            >
              <Icon name="close" size={14} color={c.inverseText} />
            </Pressable>
          </View>
          <T v="caption">사진은 통째로 분석해요. 보내기를 눌러 주세요</T>
        </View>
      )}
      <View style={styles.inputRow}>
        <Input
          containerStyle={{ flex: 1 }}
          value={text}
          onChangeText={setText}
          placeholder="문장을 붙여넣으세요"
          returnKeyType="send"
          onSubmitEditing={sendText}
          editable={!busy && !image}
          right={<IconButton name="image" label="사진 추가" onPress={pickImage} disabled={busy} />}
        />
        <Pressable
          onPress={sendText}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={image ? '사진 보내기' : '보내기'}
          style={[styles.send, { backgroundColor: canSend || busy ? c.primary : c.disabledBg }]}
        >
          {busy ? (
            <ActivityIndicator color={c.onPrimary} />
          ) : (
            <Icon name="send" size={20} color={canSend ? c.onPrimary : c.hint} />
          )}
        </Pressable>
      </View>
      {count > 0 && !image && (
        <T v="caption" style={over ? { color: c.error, fontWeight: '700' } : undefined}>
          {over ? `+${count - TEXT_MAX_CHARS} 초과 · ` : ''}
          {count}/{TEXT_MAX_CHARS}
        </T>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  langButton: {
    height: 44,
    minWidth: 44,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  streak: { flexDirection: 'row', alignItems: 'center', padding: 20 },
  bigNumber: { fontSize: 28, fontWeight: '700', lineHeight: 34 },
  quizLines: { minHeight: 57, gap: 4, justifyContent: 'center' },
  skeletonLine34: { height: 34, justifyContent: 'center' },
  skeletonLine19: { height: 19, justifyContent: 'center' },
  quizEmptyTitle: { lineHeight: 34 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  thumbRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 64, height: 64, borderRadius: 8 },
  thumbClose: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seeAll: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' },
  send: { width: 46, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
