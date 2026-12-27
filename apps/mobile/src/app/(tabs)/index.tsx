// 홈 (Figma F0 '홈') — 로고 + 학습 언어 칩 · streak 카드 · 오늘의 퀴즈 카드(학습 시작 / 검토할 표현)
//   · 앱에서 바로 저장(입력창 + 사진) · 최근 저장
//   입력창: Figma는 F4 '궁금한 표현 바로 물어보기'지만 F4는 범위 밖이라 같은 자리에서 '앱 안에서 추가'(/capture)
//   학습 시작: 검토할 표현이 남았으면 먼저 안내(설정 '학습 전 검토 안내', 기본 켬). 오늘 몇 문제 풀었으면 '이어서 학습', 남은 문제가 없으면 '추가 학습하기'
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
  OfflineBand,
  Page,
  Radio,
  Sheet,
  Skeleton,
  T,
  useColors,
  useToast,
} from '@/components/ui';
import { t } from '@/i18n';
import {
  captureErrorMessage,
  charCount,
  newClientId,
  sendCaptureImage,
  sendCaptureText,
  TEXT_MAX_CHARS,
} from '@/lib/capture-client';
import { useDeckNotice } from '@/lib/deck-notice';
import { useInbox } from '@/lib/inbox';
import { dueLabel, fetchRecent, type LibraryExpression, meaningsLine, RECENT_LIMIT } from '@/lib/library';
import { useLevelNotice } from '@/lib/level-notice';
import { usePrefs } from '@/lib/prefs';
import { languageOf, learningLangs, useProfile } from '@/lib/profile';
import { fetchTodayStatus, localDate, subscribeGraded, type TodayStatus } from '@/lib/quiz';
import { SaveGuide } from '@/components/SaveGuide';
import { ask } from '@/lib/ask';
import { inboxState } from '@/lib/review';
import { currentStreak } from '@/lib/streak';
import { supabase } from '@/lib/supabase';
import { useReconnected } from '@/lib/use-connection';

export default function Home() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { profile, refresh: refreshProfile, update } = useProfile();
  const { prefs } = usePrefs();
  const { attentionCount, captures, refresh: refreshInbox } = useInbox();
  const [quiz, setQuiz] = useState<TodayStatus | null>(null);
  const [recent, setRecent] = useState<LibraryExpression[] | null>(null);
  /** 처음부터 불러오지 못한 것이 있음 → [다시 시도]. 전에 불러온 것이 있으면 그대로 둔다 */
  const [failed, setFailed] = useState({ quiz: false, recent: false });
  const [langSheet, setLangSheet] = useState(false);
  const [guideSheet, setGuideSheet] = useState(false);
  const toast = useToast();
  useLevelNotice();
  useDeckNotice();
  const lang = languageOf(profile.target_lang);
  const langs = learningLangs(prefs.learningLangs, profile.target_lang);

  // 언어를 빨리 바꾸면 먼저 부른 응답이 늦게 올 수 있다 → 마지막에 부른 것만 쓴다
  const latest = useRef(0);
  const load = useCallback(() => {
    const n = ++latest.current;
    const mine = () => n === latest.current;
    refreshProfile();
    refreshInbox();
    setFailed({ quiz: false, recent: false });
    fetchTodayStatus(prefs.quizSize)
      .then((s) => mine() && setQuiz(s))
      .catch(() => mine() && setFailed((f) => ({ ...f, quiz: true })));
    if (profile.target_lang)
      fetchRecent(profile.target_lang)
        .then((r) => mine() && setRecent(r))
        .catch(() => mine() && setFailed((f) => ({ ...f, recent: true })));
  }, [refreshProfile, refreshInbox, prefs.quizSize, profile.target_lang]);
  useReconnected(load);

  // 분석이 끝나면 새로 불러온다. 자동 저장된 것이 숫자와 최근 저장에 바로 나온다
  const analyzing = useRef<string[]>([]);
  useEffect(() => {
    const now = captures.filter((x) => inboxState(x) === 'analyzing').map((x) => x.id);
    const finished = analyzing.current.some((id) => !now.includes(id));
    analyzing.current = now;
    if (finished) load();
  }, [captures, load]);

  // 온보딩을 마치고 탭으로 바뀐 직후엔 홈이 포커스 이벤트를 못 받음 → 마운트 때 아직 안 불렀으면 한 번 더
  const loadedOnce = useRef(false);
  const loadOnFocus = useCallback(() => {
    loadedOnce.current = true;
    load();
  }, [load]);
  // 켜 둔 채 하루가 지나면 어제 숫자가 남는다 → 앱으로 돌아올 때도 새로 불러온다
  useFocusEffect(
    useCallback(() => {
      loadOnFocus();
      const sub = AppState.addEventListener('change', (s) => s === 'active' && load());
      // 퀴즈에서 나온 뒤 끝난 작문 채점
      const graded = subscribeGraded(load);
      return () => {
        sub.remove();
        graded();
      };
    }, [loadOnFocus, load]),
  );
  useEffect(() => {
    if (!loadedOnce.current) loadOnFocus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const studiedToday = profile.last_study_date === localDate();
  // 이 언어에 저장한 표현이 하나도 없음 — '오늘은 쉬어요' 대신 저장부터 안내
  const firstTime = recent !== null && recent.length === 0;
  // 고를 표현이 남은 지금 언어 캡처 (분석 실패·자동 저장 확인은 빼고 '고르기'만) — 오늘 퀴즈도 지금 언어만이라
  const toPick = captures.filter((x) => x.lang === profile.target_lang && inboxState(x) === 'pending').length;

  const startQuiz = async () => {
    if (profile.review_reminder && toPick > 0) {
      const review = await ask(t.home.reviewFirst.title(toPick), t.home.reviewFirst.body, t.home.reviewFirst.go, {
        cancel: t.home.reviewFirst.skip,
      });
      if (review) return router.push('/review');
    }
    router.push('/quiz');
  };

  return (
    // 덩어리(연속·오늘의 퀴즈 / 앱에서 바로 저장 / 최근 저장) 사이는 32 — 16이면 구분이 잘 안 됨
    <Page
      inTab
      contentStyle={{ gap: 32 }}
      top={
        <View style={{ paddingTop: insets.top }}>
          <OfflineBand />
          <View style={styles.header}>
            <Logo />
            <Pressable
              onPress={() => setLangSheet(true)}
              accessibilityRole="button"
              accessibilityLabel={t.home.changeLang(lang?.label ?? '')}
              style={[styles.langButton, { borderColor: c.line }]}
            >
              <T v="meta" style={{ color: c.text, fontWeight: '700' }}>
                {lang ? `${lang.flag} ${lang.short}` : '—'}
              </T>
              <Icon name="down" size={16} />
            </Pressable>
          </View>
        </View>
      }
    >
      <View style={{ gap: 16 }}>
        <Card tone="fill" style={styles.streak}>
          <View style={{ flex: 1, gap: 4 }}>
            <T v="title">{t.home.streakDays(currentStreak(profile.streak_days, profile.last_study_date, localDate()))}</T>
            <T v="sub">{studiedToday ? t.home.studiedToday : t.home.keepGoing}</T>
          </View>
        </Card>

        <Card style={{ padding: 20, gap: 4 }}>
          <T v="meta" style={{ fontSize: 13 }}>
            {t.home.quiz.title}
          </T>
          {/* 로딩·숫자·빈 상태가 같은 두 줄 틀 — 언어를 바꿀 때 블럭 높이가 안 바뀌어 아래가 안 움직임 */}
          <View style={styles.quizLines}>
            {quiz === null && failed.quiz ? (
              <T v="title" style={styles.quizEmptyTitle}>
                {t.errors.loadFailed}
              </T>
            ) : quiz === null ? (
              <View style={{ gap: 4 }} accessibilityLabel={t.common.loading}>
                <View style={styles.skeletonLine34}>
                  <Skeleton width={96} height={24} />
                </View>
                <View style={styles.skeletonLine19}>
                  <Skeleton width={150} height={14} />
                </View>
              </View>
            ) : quiz.remaining ? (
              <>
                <T style={styles.bigNumber}>{quiz.done ? t.home.quiz.left(quiz.remaining) : t.common.questions(quiz.remaining)}</T>
                <T v="text" style={{ color: c.sub }}>
                  {t.home.quiz.breakdown(quiz.remaining - quiz.fresh, quiz.fresh)}
                </T>
              </>
            ) : firstTime ? (
              <>
                <T v="title" style={styles.quizEmptyTitle}>
                  {t.home.quiz.firstTitle}
                </T>
                <Pressable onPress={() => setGuideSheet(true)} accessibilityRole="button" hitSlop={8}>
                  <T v="text" style={{ color: c.text, textDecorationLine: 'underline' }}>
                    {t.home.quiz.howToSave}
                  </T>
                </Pressable>
              </>
            ) : (
              <>
                <T v="title" style={styles.quizEmptyTitle}>
                  {(quiz.goal_met ?? studiedToday) ? t.home.quiz.doneTitle : t.home.quiz.restTitle}
                </T>
                <T v="text" style={{ color: c.sub }}>
                  {quiz.extra ? t.home.quiz.emptyCaption : t.home.quiz.noExtraCaption}
                </T>
              </>
            )}
          </View>
          <View style={{ gap: 8, marginTop: 16 }}>
            {quiz === null && failed.quiz ? (
              <Button title={t.common.retry} onPress={load} />
            ) : quiz && !quiz.remaining && quiz.extra && recent !== null && recent.length > 0 ? (
              // 오늘 남은 문제가 없어도 더 풀 수 있게 (Anki 맞춤 공부처럼)
              <Button
                title={t.home.quiz.extra}
                onPress={() => router.push({ pathname: '/quiz', params: { mode: 'extra' } })}
              />
            ) : recent !== null && quiz && !quiz.remaining ? (
              <Button title={t.decks.open} onPress={() => router.push('/decks')} />
            ) : (
              <Button title={quiz?.done ? t.home.quiz.resume : t.home.quiz.start} disabled={!quiz?.remaining} onPress={startQuiz} />
            )}
            <Button
              title={attentionCount ? t.home.quiz.reviewWithCount(attentionCount) : t.home.quiz.review}
              kind="secondary"
              onPress={() => router.push('/review')}
            />
          </View>
        </Card>
      </View>

      <QuickAdd
        onSent={() => {
          toast.show(t.common.sent);
          refreshInbox();
        }}
      />

      <View style={{ gap: 8 }}>
        <T v="item">{t.home.recent.title}</T>
        {recent === null && failed.recent ? (
          <View style={styles.loadFailed}>
            <T v="sub">{t.errors.loadFailed}</T>
            <Button title={t.common.retry} kind="secondary" onPress={load} />
          </View>
        ) : recent === null ? (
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
            {/* 꽉 차면 더 있을 수 있음 → 저장 목록 탭으로 */}
            {recent.length >= RECENT_LIMIT && (
              <Pressable
                onPress={() => router.navigate('/library')}
                accessibilityRole="link"
                hitSlop={8}
                style={styles.seeAll}
              >
                <T v="meta" style={{ color: c.sub, fontSize: 14 }}>
                  {t.home.recent.seeAll}
                </T>
              </Pressable>
            )}
          </>
        ) : (
          <EmptyState
            compact
            symbol="books.vertical"
            title={t.home.recent.emptyTitle}
            caption={t.home.recent.emptyCaption}
          />
        )}
      </View>

      <Sheet visible={langSheet} onClose={() => setLangSheet(false)} title={t.home.langSheetTitle}>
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
                    latest.current++; // 앞서 부른 응답이 새 언어 아래에 채워지지 않게
                    setRecent(null);
                    setQuiz(null);
                    const err = await update({ target_lang: code });
                    // 바꾸지 못했으면 비운 자리를 지금 언어로 다시 채운다
                    if (err) {
                      toast.show(err, 'error');
                      load();
                    }
                  }
                }}
              />
            );
          })}
        </View>
        <T v="caption">{t.home.langSheetCaption}</T>
      </Sheet>

      <Sheet visible={guideSheet} onClose={() => setGuideSheet(false)} title={t.guide.title}>
        <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: 12 }}>
          <SaveGuide />
        </ScrollView>
      </Sheet>
    </Page>
  );
}

/** 앱 안에서 추가 (source=in_app_*) — 공유 확장과 같은 /capture API */
function QuickAdd({ onSent }: { onSent: () => void }) {
  const c = useColors();
  const [text, setText] = useState('');
  const [image, setImage] = useState<string | null>(null); // 고른 사진 — 보내기 버튼으로 보냄
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = charCount(text);
  const over = count > TEXT_MAX_CHARS;
  // 같은 내용을 다시 보내면 같은 번호 → 앞서 보낸 것이 서버에 남았어도 1건만 생긴다. 내용마다 번호를 기억하고 성공하면 지운다
  const sending = useRef(new Map<string, string>());

  const send = async () => {
    if (!image && (!count || over)) return;
    setBusy(true);
    setError(null);
    const auth = { kind: 'jwt' as const, jwt: (await supabase.auth.getSession()).data.session?.access_token ?? '' };
    const content = image ?? text.trim();
    const clientId = sending.current.get(content) ?? newClientId();
    sending.current.set(content, clientId);
    const r = image ? await sendCaptureImage(auth, { uri: image, clientId }) : await sendCaptureText(auth, { text, clientId });
    setBusy(false);
    if (r.ok) {
      sending.current.delete(content);
      // 사진과 글은 한 번에 하나씩 보낸다. 사진을 보냈으면 쓰던 글은 남긴다
      if (image) setImage(null);
      else setText('');
      onSent();
    } else setError(captureErrorMessage(r.code));
  };

  const pickImage = async () => {
    setError(null);
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (picked.canceled || !picked.assets[0]) return;
    setImage(picked.assets[0].uri);
  };

  const canSend = image ? !busy : !!count && !over && !busy;

  return (
    <View style={{ gap: 12 }}>
      <T v="item">{t.home.quickAdd.title}</T>
      {image && (
        <View style={styles.thumbRow}>
          <View>
            <Image source={{ uri: image }} style={[styles.thumb, { backgroundColor: c.fill }]} contentFit="cover" accessibilityLabel={t.home.quickAdd.pickedImage} />
            <Pressable
              onPress={() => setImage(null)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t.home.quickAdd.removeImage}
              hitSlop={8}
              style={[styles.thumbClose, { backgroundColor: c.inverse }]}
            >
              <Icon name="close" size={14} color={c.inverseText} />
            </Pressable>
          </View>
          <T v="caption">{count ? t.home.quickAdd.imageFirstHint : t.home.quickAdd.imageHint}</T>
        </View>
      )}
      <View style={styles.inputRow}>
        <Input
          containerStyle={{ flex: 1 }}
          value={text}
          onChangeText={setText}
          placeholder={t.home.quickAdd.placeholder}
          returnKeyType="send"
          onSubmitEditing={send}
          editable={!busy && !image}
          right={<IconButton name="image" label={t.home.quickAdd.addImage} onPress={pickImage} disabled={busy} />}
        />
        <Pressable
          onPress={send}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel={image ? t.home.quickAdd.sendImage : t.common.send}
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
          {over ? t.common.over(count - TEXT_MAX_CHARS) : ''}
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
    paddingTop: 8,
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
  loadFailed: { gap: 8 },
  seeAll: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' },
  send: { width: 46, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
