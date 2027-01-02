// 홈 (Figma F0 '홈') — 로고 + 학습 언어 칩 · streak 카드 · 오늘의 퀴즈 카드(학습 시작 / 검토할 표현)
//   · 앱에서 바로 저장(입력창 + 사진) · 최근 저장
//   입력창: Figma는 F4 '궁금한 표현 바로 물어보기'지만 F4는 범위 밖이라 같은 자리에서 '앱 안에서 추가'(/capture)
//   학습 시작: 검토할 표현이 남았으면 먼저 안내(설정 '학습 전 검토 안내', 기본 켬). 오늘 몇 문제 풀었으면 '이어서 학습', 남은 문제가 없으면 '추가 학습하기'
import { router, useFocusEffect, useIsFocused, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, type ScrollViewInstance, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { QuickAdd } from '@/components/home/QuickAdd';
import { ShortcutCard } from '@/components/home/ShortcutCard';
import { QuizCard } from '@/components/home/QuizCard';
import { StreakCard } from '@/components/home/StreakCard';
import { useHomeShow } from '@/components/home/HomeShow';
import { HEADER_OVERLAP, SleepingMascot, WakingLogo } from '@/components/home/WakingLogo';
import { SaveGuide } from '@/components/SaveGuide';
import {
  Button,
  EmptyState,
  Icon,
  ListItem,
  OfflineBand,
  Page,
  Radio,
  Sheet,
  T,
  useColors,
  useToast,
} from '@/components/ui';
import { t } from '@/i18n';
import { useDeckNotice } from '@/lib/deck-notice';
import { quizCard } from '@/lib/home-card';
import { useHomeVisits } from '@/lib/use-home-visits';
import { useInbox } from '@/lib/inbox';
import { fetchRecent, type LibraryExpression, meaningsLine, RECENT_LIMIT } from '@/lib/library';
import { applyChange, useLibraryChanges } from '@/lib/library-changes';
import { dueLabel, localDate } from '@/lib/dates';
import { useLevelNotice } from '@/lib/level-notice';
import { onNewDay } from '@/lib/new-day';
import { resyncNotifications } from '@/lib/notifications';
import { openScreen } from '@/lib/open-screen';
import { useProfile } from '@/lib/profile';
import { languageOf, learningLangs } from '@/lib/languages';
import { fetchTodayStatus, subscribeGraded, type TodayStatus } from '@/lib/quiz';
import { ask } from '@/lib/ask';
import { inboxState } from '@/lib/review';
import { studiedOn } from '@/lib/streak';
import { useStreakReward } from '@/lib/use-streak-reward';
import { useReconnected } from '@/lib/use-connection';

export default function Home() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { profile, languages, refresh: refreshProfile, update } = useProfile();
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
  /** 저장하는 중인 새 언어. 칩에 바로 보이고, 끝날 때까지 또 바꾸지 못한다 (그사이 원래 언어를 다시 고르면 '이미 그 언어'로 보고 무시된다) */
  const [changingTo, setChangingTo] = useState<string | null>(null);
  const langCode = changingTo ?? profile.target_lang;
  const lang = languageOf(langCode);
  const langs = learningLangs(languages, profile.target_lang);

  // 언어를 빨리 바꾸면 먼저 부른 응답이 늦게 올 수 있다 → 마지막에 부른 것만 쓴다
  const latest = useRef(0);
  const load = useCallback(() => {
    const n = ++latest.current;
    const mine = () => n === latest.current;
    refreshProfile();
    refreshInbox();
    setFailed({ quiz: false, recent: false });
    fetchTodayStatus(profile.quiz_size)
      .then((s) => mine() && setQuiz(s))
      .catch(() => mine() && setFailed((f) => ({ ...f, quiz: true })));
    if (profile.target_lang)
      fetchRecent(profile.target_lang)
        .then((r) => mine() && setRecent(r))
        .catch(() => mine() && setFailed((f) => ({ ...f, recent: true })));
  }, [refreshProfile, refreshInbox, profile.quiz_size, profile.target_lang]);
  useReconnected(load);
  useLibraryChanges((x) => {
    setRecent((r) => applyChange(r, x));
    // 새로 저장하면 풀 문제가 생긴다. '오늘 학습을 마쳤어요'가 잠깐 남지 않게 새로 받을 때까지 비운다
    if ('added' in x) setQuiz((q) => (q?.remaining ? q : null));
    if ('edited' in x) load(); // 돌아왔을 때 옛 뜻이 보이지 않게 미리
  });

  // 분석이 끝나면 새로 불러온다. 자동 저장된 것이 숫자와 최근 저장에 바로 나온다
  const analyzing = useRef<string[]>([]);
  useEffect(() => {
    const now = captures.filter((x) => inboxState(x) === 'analyzing').map((x) => x.id);
    const finished = analyzing.current.some((id) => !now.includes(id));
    analyzing.current = now;
    if (finished) {
      load();
      resyncNotifications(); // 자동 저장으로 첫 표현이 생겼을 수 있다
    }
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
      const newDay = onNewDay(load);
      return () => {
        sub.remove();
        graded();
        newDay();
      };
    }, [loadOnFocus, load]),
  );
  useEffect(() => {
    if (!loadedOnce.current) loadOnFocus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const studiedToday = studiedOn(profile.last_study_date, localDate());
  // 마스코트: 오늘 목표를 채우기 전과, 채운 것을 아직 축하하지 않았을 때(reward.due) 잔다
  const reward = useStreakReward(profile.id, profile.last_study_date);
  const focused = useIsFocused();
  const sleeper = useRef<ViewInstance>(null);
  /** 머리말이 마스코트를 넘겨받은 보상, 로고의 따옴표가 된 보상 */
  const [woken, setWoken] = useState<string | null>(null);
  const [landed, setLanded] = useState<string | null>(null);
  const { due } = reward;
  const onReady = useCallback(() => setWoken(due), [due]);
  const onLand = useCallback(() => {
    setWoken(due);
    setLanded(due);
  }, [due]);
  // 내려 둔 채로 학습하고 오면 깨어나는 모습이 화면 밖에서 끝난다 → 학습 화면이 다 덮은 뒤 홈을 맨 위로 올려 둔다
  const scroller = useRef<ScrollViewInstance>(null);
  const studying = usePathname() === '/quiz';
  useEffect(() => {
    if (!studying) return;
    const timer = setTimeout(() => scroller.current?.scrollTo({ y: 0, animated: false }), 600);
    return () => clearTimeout(timer);
  }, [studying]);
  // 홈에 나온 뒤에야 목표를 채운 것을 알았을 때 (작문 채점이 늦게 끝남). 깨어나기 전에 올린다
  const waking = !!due && !reward.play && focused;
  useEffect(() => {
    if (waking) scroller.current?.scrollTo({ y: 0, animated: true });
  }, [waking]);
  const awake = due ? landed === due : studiedToday;
  const show = useHomeShow();
  const { waiting, peek } = useHomeVisits({ show, ready: !reward.loading, awake, waking: !!due, focused });
  const asleep = !reward.loading && (due ? woken !== due : !studiedToday);
  const card = quizCard(quiz, failed, recent && recent.length);
  // 고를 표현이 남은 지금 언어 캡처 (분석 실패·자동 저장 확인은 빼고 '고르기'만) — 오늘 퀴즈도 지금 언어만이라
  const toPick = captures.filter((x) => x.lang === profile.target_lang && inboxState(x) === 'pending').length;

  const startQuiz = async () => {
    if (profile.review_reminder && toPick > 0) {
      const review = await ask(t.home.reviewFirst.title(toPick, lang?.label ?? ''), t.home.reviewFirst.body, t.home.reviewFirst.go, {
        cancel: t.home.reviewFirst.skip,
      });
      if (review === null) return; // 뒤로 버튼은 창만 닫는다
      if (review) return openScreen({ pathname: '/review', params: { lang: profile.target_lang } });
    }
    openScreen('/quiz');
  };

  return (
    // 덩어리(연속·오늘의 퀴즈 / 앱에서 바로 저장 / 최근 저장) 사이는 32 — 16이면 구분이 잘 안 됨
    <Page
      inTab
      scroller={scroller}
      // 카드와 마스코트가 어긋나지 않게 로고로 돌려보낸다
      onDrag={show.stop}
      contentStyle={{ gap: 32, paddingTop: 16 + HEADER_OVERLAP }}
      top={
        // 본문이 아래쪽에 조금 겹친다. 로고로 뛰는 마스코트가 본문에 가리지 않게 위에 그린다
        <View pointerEvents="box-none" style={{ paddingTop: insets.top, marginBottom: -HEADER_OVERLAP, zIndex: 1 }}>
          <OfflineBand />
          <View style={styles.header} pointerEvents="box-none">
            <WakingLogo show={show} awake={awake} waiting={waiting} wake={reward.play && landed !== due} sleeper={sleeper} onReady={onReady} onLand={onLand} />
            <Pressable
              onPress={() => setLangSheet(true)}
              disabled={changingTo !== null}
              accessibilityRole="button"
              accessibilityLabel={t.home.changeLang(lang?.label ?? '')}
              style={[styles.langButton, { borderColor: c.line, backgroundColor: c.bg }, changingTo !== null && { opacity: 0.5 }]}
            >
              <T v="meta" maxFontSizeMultiplier={1.5} style={{ color: c.text, fontWeight: '700' }}>
                {lang ? `${lang.flag} ${lang.short}` : '—'}
              </T>
              <Icon name="down" size={16} />
            </Pressable>
          </View>
        </View>
      }
    >
      <View style={{ gap: 16 }}>
        <StreakCard
          reward={reward}
          streakDays={profile.streak_days}
          lastStudyDate={profile.last_study_date}
          sleeper={asleep && <SleepingMascot ref={sleeper} on={focused} peek={peek} />}
          show={show}
        />

        <QuizCard
          card={card}
          finishedToday={studiedToday}
          reviewCount={attentionCount}
          onStart={startQuiz}
          onRetry={load}
          onHowToSave={() => setGuideSheet(true)}
        />
      </View>

      <View style={{ gap: 12 }}>
        <QuickAdd
          onSent={() => {
            toast.show(t.common.sent);
            refreshInbox();
          }}
        />
        <ShortcutCard userId={profile.id} lang={profile.target_lang} />
      </View>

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
                onPress={() => openScreen({ pathname: '/expression/[id]', params: { id: e.id } })}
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
                selected={code === langCode}
                right={<Radio selected={code === langCode} />}
                onPress={async () => {
                  setLangSheet(false);
                  if (code !== langCode && changingTo === null) {
                    latest.current++; // 앞서 부른 응답이 새 언어 아래에 채워지지 않게
                    const before = { recent, quiz };
                    setRecent(null);
                    setQuiz(null);
                    setChangingTo(code);
                    const err = await update({ target_lang: code });
                    setChangingTo(null);
                    // 바꾸지 못했으면 보던 것을 되돌리고 새로 부른다 (연결이 없으면 되돌린 것이 남는다)
                    if (err) {
                      toast.show(err, 'error');
                      setRecent(before.recent);
                      setQuiz(before.quiz);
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
        <View style={{ gap: 12 }}>
          <SaveGuide />
        </View>
      </Sheet>
    </Page>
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
  loadFailed: { gap: 8 },
  seeAll: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' },
});
