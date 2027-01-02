// 온보딩 뒤 튜토리얼 — 가짜 화면에서 검토할 표현 → 저장 → 학습 → 저장 목록을 한 번 눌러 본다
//   마스코트가 인사하고, 장면마다 말풍선으로 안내한다 (GuideMascot.tsx)
//   서버를 부르거나 기기에 저장하지 않는다. 눌러야 할 것만 진하게 보이고 나머지는 흐리고 눌리지 않는다
import { SymbolView } from 'expo-symbols';
import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { type Image, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { BigWord } from '@/components/BigWord';
import { Marked } from '@/components/Marked';
import { type Act, GUIDE_LAND, GuideMascot, HelloMascot, type Look, type OnPlace, type Place } from '@/components/onboarding/GuideMascot';
import { Pop, Rise } from '@/components/Pop';
import { Pulse } from '@/components/Pulse';
import { ROLL } from '@/components/RollingWordmark';
import { Button, Card, Checkbox, Icon, Input, ListItem, Page, ProgressBar, T, TopBar, useColors } from '@/components/ui';
import { Wordmark } from '@/components/Wordmark';
import { t } from '@/i18n';
import { softHaptic, successHaptic, tapHaptic } from '@/lib/haptics';
import { ASK_AT, LEAP_AT } from '@/lib/mascot-hello';
import { useSettled } from '@/lib/use-settled';

export const SCENES = ['intro', 'inbox', 'pick', 'start', 'front', 'back', 'cloze', 'library'] as const;
type Scene = (typeof SCENES)[number];

interface Props {
  /** 몇 번째 장면 */
  at: number;
  lang: string | undefined;
  /** 고른 표현. 저장 목록 장면에 그대로 나온다. null이면 문제로 낼 표현 하나 */
  picks: string[] | null;
  onPick: (picks: string[]) => void;
  onNext: () => void;
  /** 없으면 뒤로 버튼을 숨긴다 (첫 장면) */
  onBack?: () => void;
  onSkip: () => void;
  saving: boolean;
  /** 저장하지 못했을 때의 안내 */
  error?: ReactNode;
}

export function Tutorial(props: Props) {
  const { at, lang, onPick, onNext, onSkip, saving } = props;
  const scene = SCENES[at];
  const word = t.tutorial.samples[lang ?? 'en'] ?? t.tutorial.samples.en;
  const picks = props.picks ?? [word.word];
  const settled = useSettled(scene); // 장면이 바뀐 직후의 누름은 무시한다
  const next = () => settled() && onNext();
  /** 마스코트가 마지막으로 선 자리. 다음 장면에서 거기서부터 뛰어온다 */
  const place = useRef<Place | null>(null);
  const onPlace = useCallback((to: Place) => {
    const from = place.current;
    place.current = to;
    return from;
  }, []);
  /** 표현을 고르거나 뺐을 때 마스코트의 반응 */
  const [act, setAct] = useState<Act>();
  const pick = (list: string[]) => {
    if (list.length > picks.length) setAct({ kind: 'nod' });
    else if (!list.length) setAct({ kind: 'puzzled' });
    onPick(list);
  };
  const frame = { ...props, scene, onPlace, onSkip: () => settled() && onSkip() };
  switch (scene) {
    case 'intro':
      return <Intro key={scene} {...frame} onNext={next} />;
    case 'front':
    case 'back':
      return <FlashCard key={scene} frame={frame} word={word} back={scene === 'back'} onNext={next} />;
    case 'cloze':
      return <Cloze key={scene} frame={frame} word={word} onNext={next} />;
    default:
      return (
        <Frame key={scene} {...frame} act={scene === 'pick' ? act : undefined} footer={
            scene === 'library' && (
              <Pulse on={!saving}>
                <Button title={t.tutorial.done} loading={saving} onPress={next} />
              </Pulse>
            )
          }>
          {scene === 'inbox' && <HomeCard pending onPress={next} />}
          {scene === 'pick' && <Pick word={word} picks={picks} onChange={pick} onSave={next} />}
          {scene === 'start' && <HomeCard onPress={next} />}
          {scene === 'library' && <Library word={word} picks={picks} />}
        </Frame>
      );
  }
}

/** '동작 줄이기'를 켰을 때 인사를 보여 주는 시간 */
const HELLO_MS = 2000;
const LINE = 54;
const LOGO = 44;

/** 로고의 따옴표가 마스코트로 깨어나 뛰어내리고, 글이 위로 넘어가며 인사한 뒤 사용법을 볼지 묻는다. 버튼은 그 뒤에 나온다 */
function Intro({ onNext, onBack, onSkip, saving, error, onPlace }: Props & { onPlace: OnPlace }) {
  const c = useColors();
  const still = useReducedMotion();
  const [asking, setAsking] = useState(false);
  const scale = Math.min(useWindowDimensions().fontScale, 1.3);
  const line = LINE * scale;
  const mark = useRef<ComponentRef<typeof Image>>(null);
  /** 위로 넘어간 줄 수: 로고, 인사, 질문 */
  const turn = useSharedValue(still ? 1 : 0);
  const shown = useSharedValue(0);
  useEffect(() => {
    const askAt = still ? HELLO_MS : ASK_AT;
    shown.set(withTiming(1, { duration: 420 }));
    if (!still) turn.set(withDelay(LEAP_AT, withTiming(1, ROLL)));
    const timer = setTimeout(() => {
      setAsking(true);
      turn.set(withTiming(2, ROLL));
    }, askAt);
    return () => clearTimeout(timer);
  }, [turn, shown, still]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  const cards = useAnimatedStyle(() => ({ transform: [{ translateY: -turn.value * line }] }));
  const buttons = useAnimatedStyle(() => ({ opacity: interpolate(turn.value, [1.6, 2], [0, 1], 'clamp') }));
  return (
    <Page
      scroll={false}
      top={<TopBar onBack={onBack && (() => !saving && onBack())} />}
      footer={
        <Animated.View
          style={[{ gap: 8 }, buttons]}
          pointerEvents={asking ? 'auto' : 'none'}
          accessibilityElementsHidden={!asking}
          importantForAccessibility={asking ? 'auto' : 'no-hide-descendants'}
        >
          {error}
          <Button title={t.tutorial.intro.yes} disabled={saving} onPress={onNext} />
          <Button title={t.tutorial.skip} kind="ghost" loading={saving} onPress={onSkip} />
        </Animated.View>
      }
    >
      <View style={styles.intro}>
        <Animated.View style={fade}>
          <View style={{ height: line, overflow: 'hidden' }}>
            <Animated.View style={cards}>
              {/* 따옴표 자리에는 마스코트가 있다. 그림은 자리만 재고 바탕색으로 숨긴다 */}
              <View style={[styles.logo, { height: line }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Wordmark size={LOGO * scale} color={c.text} markColor={c.bg} markRef={mark} />
              </View>
              {[t.tutorial.intro.hello, t.tutorial.intro.title].map((x, i) => (
                <T
                  key={x}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.3}
                  // 웹에는 textAlignVertical이 없다
                  style={[styles.hello, { height: line, lineHeight: Platform.OS === 'web' ? line : undefined }]}
                  accessibilityElementsHidden={asking !== (i === 1)}
                  importantForAccessibility={asking === (i === 1) ? 'auto' : 'no'}
                >
                  {x}
                </T>
              ))}
            </Animated.View>
          </View>
          <HelloMascot mark={mark} onPlace={onPlace} />
        </Animated.View>
      </View>
    </Page>
  );
}

type FrameProps = Props & { scene: Scene; onPlace: OnPlace };

/** 말풍선 옆에서 누를 곳을 보는 눈길. 첫 인사에서는 쓰지 않는다 */
const LOOK: Record<Scene, Look> = {
  intro: { x: 0, y: 44 },
  inbox: { x: 30, y: 38 },
  pick: { x: 19, y: 43 },
  start: { x: 34, y: 35 },
  front: { x: 12, y: 45 },
  back: { x: 12, y: 45 },
  cloze: { x: 37, y: 31 },
  library: { x: 12, y: 45 },
};

/** 장면의 틀: 진행 막대, 마스코트의 말풍선 안내, 가짜 화면, 아래 버튼. fill: 가짜 화면이 아래 버튼까지 채운다 */
function Frame({
  at,
  scene,
  onBack,
  onSkip,
  saving,
  error,
  sub,
  footer,
  fill = false,
  showEnd,
  onPlace,
  act,
  look = LOOK[scene],
  typing = false,
  children,
}: FrameProps & {
  sub?: string;
  footer?: ReactNode;
  fill?: boolean;
  showEnd?: boolean;
  act?: Act;
  look?: Look;
  /** 답을 적는 동안에는 재촉하듯 콩콩하지 않는다 */
  typing?: boolean;
  children: ReactNode;
}) {
  const c = useColors();
  const step = scene === 'intro' || scene === 'cloze' ? null : t.tutorial.steps[scene];
  return (
    <Page
      scroll={!fill}
      showEnd={showEnd}
      top={
        <>
          <TopBar
            title={t.tutorial.title}
            onBack={onBack && (() => !saving && onBack())}
            right={{ label: t.tutorial.skip, onPress: onSkip, disabled: saving }}
          />
          <View style={styles.progress}>
            <ProgressBar value={at / (SCENES.length - 1)} />
          </View>
        </>
      }
      contentStyle={{ gap: 24 }}
      footer={
        error || footer ? (
          <>
            {error}
            {footer}
          </>
        ) : undefined
      }
    >
      <View style={styles.say}>
        <GuideMascot scene={scene} look={look} act={act} nudge={!typing} onPlace={onPlace} />
        {/* 첫 인사 자리에서 멀리 뛰어올 때는 다 온 다음에 말한다 */}
        <Rise delay={scene === 'inbox' ? GUIDE_LAND : undefined} style={[styles.bubble, { backgroundColor: c.fill }]}>
          <View style={[styles.beak, { backgroundColor: c.fill }]} />
          {/* 제목의 줄바꿈은 넓은 화면에 맞춘 것이라 말풍선에서는 이어 쓴다 */}
          <T v="heading">{(step?.title ?? t.tutorial.steps.cloze.title).replace('\u2028', ' ')}</T>
          <T v="sub">{sub ?? step?.sub}</T>
        </Rise>
      </View>
      <Rise delay={200} duration={320} y={16} style={fill ? { flex: 1 } : undefined}>
        {children}
      </Rise>
    </Page>
  );
}

type Word = (typeof t.tutorial.samples)[string];

/** 지금 누를 것이 아닌 부분 */
const Dim = ({ children }: { children: ReactNode }) => (
  <View style={{ opacity: 0.35 }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {children}
  </View>
);

const nothing = () => {};

/** 홈의 '오늘의 학습' 카드 (home/QuizCard). pending: 검토할 표현이 하나 있고 풀 문제는 아직 없다 */
function HomeCard({ pending = false, onPress }: { pending?: boolean; onPress: () => void }) {
  const start = <Button title={t.home.quiz.start} onPress={pending ? nothing : onPress} />;
  const review = <Button title={pending ? t.home.quiz.reviewWithCount(1) : t.home.quiz.review} kind="secondary" onPress={pending ? onPress : nothing} />;
  const head = (
    <View style={{ gap: 4 }}>
      <T v="meta" style={{ fontSize: 13 }}>
        {t.home.quiz.title}
      </T>
      <T v="display">{t.common.questions(pending ? 0 : 2)}</T>
    </View>
  );
  return (
    <Card style={styles.card}>
      {pending ? <Dim>{head}</Dim> : head}
      <View style={{ gap: 8, marginTop: 12 }}>
        {pending ? <Dim>{start}</Dim> : <Pulse>{start}</Pulse>}
        {pending ? <Pulse>{review}</Pulse> : <Dim>{review}</Dim>}
      </View>
    </Card>
  );
}

const candidates = (word: Word) => [word, ...word.pick.more];

/** 표현 고르기 (capture/Picker). 고른 표현만 문장에서 형광으로 칠한다 */
function Pick({ word, picks, onChange, onSave }: { word: Word; picks: string[]; onChange: (picks: string[]) => void; onSave: () => void }) {
  const c = useColors();
  const list = candidates(word);
  return (
    <View style={{ gap: 16 }}>
      <Card tone="fill">
        <Marked sentence={word.pick.sentence} expressions={picks} underline style={[styles.sentence, { color: c.text }]} />
      </Card>
      <View>
        {list.map((x, i) => {
          const on = picks.includes(x.word);
          return (
            <ListItem
              key={x.word}
              title={x.word}
              sub={x.meaning}
              selected={on}
              divider={i < list.length - 1}
              onPress={() => {
                tapHaptic();
                onChange(on ? picks.filter((p) => p !== x.word) : [...picks, x.word]);
              }}
              right={<Checkbox checked={on} />}
            />
          );
        })}
      </View>
      <Pulse on={picks.length > 0}>
        <Button
          title={picks.length ? t.capture.saveSelected(picks.length) : t.capture.picker.pickPrompt}
          disabled={!picks.length}
          onPress={() => {
            successHaptic();
            onSave();
          }}
        />
      </Pulse>
    </View>
  );
}

/** 플래시카드 (quiz/Questions). 실제 화면처럼 카드가 아래 버튼까지 채운다 */
function FlashCard({ frame, word, back, onNext }: { frame: FrameProps; word: Word; back: boolean; onNext: () => void }) {
  const c = useColors();
  const go = () => {
    tapHaptic();
    onNext();
  };
  return (
    <Frame
      {...frame}
      fill
      footer={
        back ? (
          <View style={styles.row}>
            {[t.quiz.rating.again, t.quiz.rating.hard, t.quiz.rating.easy].map((label) => (
              <Pulse key={label} style={{ flex: 1 }}>
                <Button title={label} kind="secondary" onPress={go} />
              </Pulse>
            ))}
          </View>
        ) : (
          <Pulse>
            <Button title={t.quiz.flashcard.flip} onPress={go} />
          </Pulse>
        )
      }
    >
      <Card style={styles.flash}>
        {back ? (
          <BigWord size={20} maxScale={2} inset={45} style={{ color: c.sub, textAlign: 'center' }}>
            {word.word}
          </BigWord>
        ) : (
          <T v="meta">{t.quiz.flashcard.round(1)}</T>
        )}
        <BigWord size={36} longSize={24} maxScale={1.3} inset={45} style={{ textAlign: 'center' }}>
          {back ? word.meaning : word.word}
        </BigWord>
        <Marked sentence={word.sentence} expressions={[word.word]} style={[styles.sentence, { color: back ? c.text : c.sub, textAlign: 'center' }]} />
        {back && (
          <T v="caption" style={{ textAlign: 'center' }}>
            {word.translation}
          </T>
        )}
      </Card>
    </Frame>
  );
}

const plain = (x: string) => x.trim().replace(/\s+/g, ' ').toLowerCase();

/** 빈칸 (quiz/Questions). 채점은 여기서 글자만 견준다 */
function Cloze({ frame, word, onNext }: { frame: FrameProps; word: Word; onNext: () => void }) {
  const c = useColors();
  const [answer, setAnswer] = useState('');
  /** 채점한 답. '모르겠어요'면 빈 글 */
  const [graded, setGraded] = useState<string | null>(null);
  const [act, setAct] = useState<Act>();
  const ok = graded !== null && plain(graded) === plain(word.word);
  const submit = (value: string) => {
    if (plain(value) === plain(word.word)) successHaptic();
    else if (value.trim()) softHaptic();
    setGraded(value);
    setAct({ kind: plain(value) === plain(word.word) ? 'nod' : 'puzzled' });
  };
  return (
    <Frame
      {...frame}
      sub={t.tutorial.steps.cloze.sub(word.word)}
      act={act}
      typing={graded === null}
      // 적는 동안에는 글자를 따라가고, 채점한 뒤에는 '다음' 버튼을 본다
      look={graded !== null ? LOOK.library : answer ? { x: Math.min(answer.length * 6, 54) - 10, y: 38 } : undefined}
      showEnd={graded !== null}
      footer={
        graded !== null ? (
          <Pulse>
            <Button title={t.common.next} settle onPress={onNext} />
          </Pulse>
        ) : (
          <View style={styles.row}>
            <Button title={t.quiz.cloze.dontKnow} kind="ghost" style={{ flex: 1 }} settle onPress={() => submit('')} />
            <Pulse on={!!answer.trim()} style={{ flex: 1 }}>
              <Button title={t.common.confirm} disabled={!answer.trim()} onPress={() => submit(answer)} />
            </Pulse>
          </View>
        )
      }
    >
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <T style={[styles.blank, { color: c.text }]}>{word.sentence.replace(word.word, '____')}</T>
          <T v="sub">{word.translation}</T>
          <T v="caption">{t.quiz.cloze.meaning(word.meaning)}</T>
        </View>
        {graded === null ? (
          <Pulse on={!answer.trim()}>
            <Input
              value={answer}
              onChangeText={setAnswer}
              placeholder={t.quiz.cloze.placeholder}
              accessibilityLabel={t.quiz.result.myAnswer}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => answer.trim() && submit(answer)}
            />
          </Pulse>
        ) : (
          <>
            <View style={[styles.answer, { borderColor: c.line, backgroundColor: c.fill }]}>
              <T v="body" style={{ flex: 1 }}>
                {graded.trim() || t.quiz.result.unknown}
              </T>
              {ok ? (
                <Pop>
                  <Icon name="check" size={22} color={c.success} />
                </Pop>
              ) : (
                <Icon name="close" size={20} color={c.error} />
              )}
            </View>
            <Rise
              style={[
                styles.verdict,
                ok ? { backgroundColor: c.successBg, borderColor: c.success } : { backgroundColor: c.errorBg, borderColor: c.error },
              ]}
            >
              <T v="item" style={{ color: ok ? c.success : c.error }}>
                {ok ? t.quiz.correct : t.quiz.wrong}
              </T>
              {!ok && (
                <T v="sub" style={{ color: c.text }}>
                  {t.quiz.cloze.correctAnswer(word.word)}
                </T>
              )}
            </Rise>
          </>
        )}
      </View>
    </Frame>
  );
}

/** 저장 목록 탭 */
function Library({ word, picks }: { word: Word; picks: string[] }) {
  const c = useColors();
  const saved = candidates(word).filter((x) => picks.includes(x.word));
  const scale = useWindowDimensions().fontScale;
  const tabs = [
    { label: t.tabs.home, icon: { ios: 'house', android: 'home', web: 'home' } },
    { label: t.tabs.library, icon: { ios: 'books.vertical', android: 'menu_book', web: 'menu_book' }, on: true },
    { label: t.tabs.settings, icon: { ios: 'gearshape', android: 'settings', web: 'settings' } },
  ] as const;
  return (
    <Card style={{ ...styles.card, paddingBottom: 12 }}>
      <T v="heading">{t.library.title}</T>
      <View>
        {saved.map((x, i) => (
          <ListItem key={x.word} title={x.word} sub={x.meaning} meta={t.time.tomorrow} divider={i < saved.length - 1} />
        ))}
      </View>
      <View
        style={[styles.tabs, { borderTopColor: c.divider }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {tabs.map((x) => (
          <View key={x.label} style={[styles.tab, !('on' in x) && { opacity: 0.35 }]}>
            <SymbolView name={x.icon} size={22 / scale} tintColor={c.text} style={styles.icon} />
            <T v="meta" maxFontSizeMultiplier={1.3} style={{ color: c.text, fontWeight: 'on' in x ? '700' : '500' }}>
              {x.label}
            </T>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  progress: { paddingHorizontal: 20, paddingTop: 16 },
  card: { padding: 20, gap: 4 },
  sentence: { fontSize: 15, lineHeight: 22 },
  flash: { flex: 1, marginBottom: 8, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  row: { flexDirection: 'row', gap: 8 },
  intro: { flex: 1, justifyContent: 'center' },
  logo: { alignItems: 'center', justifyContent: 'center' },
  // zIndex: 첫 인사 자리에서 뛰어올 때 아래 카드에 가리지 않게
  say: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, zIndex: 1 },
  bubble: { flex: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, gap: 4 },
  beak: { position: 'absolute', left: -4, bottom: 16, width: 10, height: 10, borderRadius: 2, transform: [{ rotate: '45deg' }] },
  hello: { fontSize: 30, fontWeight: '700', textAlign: 'center', textAlignVertical: 'center', includeFontPadding: false },
  blank: { fontSize: 17, fontWeight: '700', lineHeight: 24 },
  answer: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  verdict: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 4 },
  tabs: { flexDirection: 'row', borderTopWidth: 1, marginTop: 12, paddingTop: 12 },
  tab: { flex: 1, alignItems: 'center', gap: 4 },
  icon: { width: 24, height: 24 },
});
