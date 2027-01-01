// 문제 한 개 화면 (Figma 6-1 ~ 6-4)
//   플래시카드: 앞(n번째 학습, 예문 속 표현에 형광) → 뒤집기 → 다시·어려움·쉬움
//     다시(1)=FSRS Again: 기록하고 이번 세트 맨 뒤에 같은 카드를 다시 붙인다 (quiz.tsx) → 오늘 한 번 더 봄
//     어려움(2)=Hard · 쉬움(3)=Good: 다음 날짜는 FSRS가 정함
//   빈칸: 바로 채점(/grade) → 정답 초록·오답 빨강. 문장 아래에 한국어 번역(정답에 해당하는 말은 굵게)과 뜻
//   작문: 저장한 문장의 번역(d)이나 상황(e)과 뜻을 보고 쓴다. 써야 할 표현은 힌트를 열어야 나온다
//     제출하면 AI 채점을 기다리지 않고 '다음'. 채점 결과는 결과 화면에 붙는다
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, type StyleProp, StyleSheet, type TextStyle, useWindowDimensions, View } from 'react-native';

import { BigWord } from '@/components/BigWord';
import { highlightStyle, Marked } from '@/components/Marked';
import { QUIZ_MASCOT_ROOM, QuizMascot } from '@/components/mascot/Mascot';
import { Pop, Rise } from '@/components/Pop';
import { Text } from '@/components/Text';
import { Button, Card, ErrorText, Icon, Input, Page, T, Toggle, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { a11yState, spoken } from '@/lib/a11y';
import { rubyUnits, type RubyUnit, sizedSentence, targetRanges } from '@/lib/cloze';
import { composeSituation } from '@/lib/compose';
import { errorMessage } from '@/lib/errors';
import { flashcardWord, useFurigana } from '@/lib/furigana';
import { answerWithReading, flashcardSentence, keepKatakana, shownReading } from '@/lib/text-match';
import { withArticle } from '@/lib/grammar';
import { softHaptic, successHaptic, tapHaptic } from '@/lib/haptics';
import { markedParts } from '@/lib/marks';
import { clozeTranslation, composeTranslation, grade, type GradeResult, type QuizItem } from '@/lib/quiz';
import { useReportContext } from '@/lib/report-context';
import { useSettled } from '@/lib/use-settled';
import { UserError } from '@/lib/user-error';

import { type Outcome, type QProps, since, isCompose, correctedAnswer, modelAnswer, useStartTime, useRequestId } from './model';

/** 카드의 큰 글자는 이미 커서, 글자를 크게 쓰는 기기에서도 조금만 키운다 */
const BIG_MAX_SCALE = 1.3;
/** 화면 여백 20 + 카드 테두리 1 + 카드 안 여백 24 */
const BIG_INSET = 45;

export function QuestionView(props: QProps) {
  useReportContext(`${props.item.type} ${props.item.quiz_item_id}`);
  if (props.item.type === 'flashcard') return <Flashcard {...props} />;
  if (isCompose(props.item)) return <Compose {...props} />;
  return <Cloze {...props} />;
}

// 6-1 · 6-2
function Flashcard({ item, reps, sessionId, top, onNext, onLock }: QProps) {
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useStartTime();
  const requestId = useRequestId();

  const flip = () => {
    tapHaptic();
    setFlipped(true);
  };
  // 어느 버튼이든 채점(review_logs)은 보낸다. '다시'를 세트 뒤에 붙이는 건 onNext를 받은 quiz.tsx
  const rate = async (r: 1 | 2 | 3) => {
    tapHaptic();
    setBusy(true);
    setError(null);
    onLock(true);
    try {
      const result = await grade({ item, sessionId, requestId, selfRating: r, latencyMs: since(started.current) });
      // 응답을 못 받고 다른 버튼을 눌렀으면 서버에 남은 첫 평가를 따른다
      onNext({ item, answer: null, rating: result.rating as Outcome['rating'], result });
    } catch (e) {
      setError(errorMessage(e, t.errors.saveFailedRetry));
      setBusy(false);
      onLock(false);
    }
  };

  return (
    <Page
      top={top}
      scroll={false}
      footer={
        <>
          {error && <ErrorText>{error}</ErrorText>}
          {flipped ? (
            <View style={styles.rateRow}>
              {(
                [
                  [1, t.quiz.rating.again],
                  [2, t.quiz.rating.hard],
                  [3, t.quiz.rating.easy],
                ] as const
              ).map(([r, label]) => (
                <Button key={r} title={label} kind="secondary" style={{ flex: 1 }} disabled={busy} settle onPress={() => rate(r)} />
              ))}
            </View>
          ) : (
            <Button title={t.quiz.flashcard.flip} settle onPress={flip} />
          )}
        </>
      }
    >
      <FlashcardFace item={item} flipped={flipped} onFlip={flip} round={reps + 1} />
    </Page>
  );
}

/** 누른 채 이보다 움직였으면 누른 것이 아니라 밀거나 내려 읽으려던 것 */
const TAP_SLOP = 12;

/** 플래시카드의 앞뒤 (카드 연습 app/practice.tsx와 같이 쓴다). 앞면은 카드 아무 데나 눌러도 뒤집힌다.
 *  round: 앞면 위 'n번째 학습'. 없으면 숨긴다. guide: 카드 맨 아래 한 줄 (카드 연습의 조작 안내) */
export function FlashcardFace({
  item,
  flipped,
  onFlip,
  round,
  guide,
}: {
  item: QuizItem;
  flipped: boolean;
  onFlip: () => void;
  round?: number;
  guide?: ReactNode;
}) {
  const c = useColors();
  /** 누르기 시작한 자리 */
  const from = useRef([0, 0]);
  const settled = useSettled(); // 앞 카드에서 두 번 누른 것이 다음 카드를 뒤집지 않게
  const front = item.prompt.front ?? withArticle(item.expression, item.grammar ?? (item.article ? { article: item.article } : null));
  const reading = shownReading(item.prompt.reading ?? item.reading, front);
  const frontSentence = flashcardSentence(item);
  const furigana = useFurigana(item);
  // 예문 속 문제 단어: 앞면에서는 읽기를 가리고(읽기도 떠올려야 함), 뒷면에서는 모두 보여 준다
  const word = flashcardWord(item);
  const target = frontSentence ? targetRanges(frontSentence, word) : [];
  const sentenceTranslation = item.context === frontSentence ? item.context_translation : item.prompt.example_translation;

  return (
    // 화면 읽기는 안의 글을 읽고 아래 '뜻 보기' 버튼으로 뒤집는다
    <Pressable
      accessible={false}
      style={{ flex: 1 }}
      onPressIn={(e) => {
        from.current = [e.nativeEvent.pageX, e.nativeEvent.pageY];
      }}
      onPress={(e) => {
        const [x, y] = from.current;
        const moved = Math.hypot(e.nativeEvent.pageX - x, e.nativeEvent.pageY - y) > TAP_SLOP;
        if (!flipped && !moved && settled()) onFlip();
      }}
    >
      <Card style={styles.quizCard}>
        {/* 뜻이나 예문이 길면 카드 안에서 스크롤 (버튼을 덮지 않게).
            key: 앞면을 내려 읽고 뒤집어도 뒷면은 맨 위의 뜻부터 보이게 */}
        <ScrollView key={flipped ? 'back' : 'front'} style={styles.quizCardScroll} contentContainerStyle={styles.quizCardBody}>
          {!flipped ? (
            <>
              {round !== undefined && <T v="meta">{t.quiz.flashcard.round(round)}</T>}
              <BigWord size={36} longSize={24} maxScale={BIG_MAX_SCALE} inset={BIG_INSET} style={styles.center}>
                {front}
              </BigWord>
              {frontSentence &&
                (furigana.parts ? (
                  <RubySentence
                    units={rubyUnits(furigana.parts, { mark: target, hide: target })}
                    label={frontSentence}
                    center
                    style={[styles.sentence, { color: c.sub }]}
                  />
                ) : (
                  <Marked
                    sentence={frontSentence}
                    expressions={[word]}
                    style={[styles.sentence, { color: c.sub }]}
                  />
                ))}
            </>
          ) : (
            <>
              {/* 아주 큰 글씨에서도 아래의 뜻보다 커지지 않게 */}
              <BigWord size={20} maxScale={2} inset={BIG_INSET} style={{ color: c.sub, textAlign: 'center' }}>
                {front}
              </BigWord>
              {reading && <T v="sub" style={styles.center}>{reading}</T>}
              <BigWord size={36} longSize={24} maxScale={BIG_MAX_SCALE} inset={BIG_INSET} style={styles.center}>
                {item.meaning}
              </BigWord>
              {frontSentence &&
                (furigana.parts ? (
                  <RubySentence
                    units={rubyUnits(furigana.parts, { mark: target })}
                    label={frontSentence}
                    center
                    style={[styles.example, { color: c.text }]}
                  />
                ) : (
                  <Marked sentence={frontSentence} expressions={[word]} style={[styles.example, { color: c.text }]} />
                ))}
              {sentenceTranslation && <T v="caption" style={styles.center}>{sentenceTranslation}</T>}
              {item.tip && <T v="caption" style={styles.center}>{item.tip}</T>}
            </>
          )}
        </ScrollView>
        {/* 앞뒤 모두 카드 맨 아래 같은 자리 */}
        <FuriganaToggle furigana={furigana} />
        {guide}
      </Card>
    </Pressable>
  );
}

/**
 * 문제가 뜰 때 키보드도 같이 올릴지. 글씨가 아주 크면 키보드 위에 문제와 입력 칸이 같이 안 들어가 문제가 위로 밀려 안 보인다.
 *   그때는 문제부터 읽게 두고, 입력 칸을 누르면 올린다
 */
function useRoomForKeyboard(): boolean {
  const { height, fontScale } = useWindowDimensions();
  return height / fontScale >= 600;
}

// 6-3 빈칸 단답형 · 즉시 채점
function Cloze({ item, sessionId, top, onNext, onLock }: QProps) {
  const c = useColors();
  const [answer, setAnswer] = useState('');
  /** 채점을 기다리는 버튼. 누른 버튼에 기다리는 표시를 띄운다 */
  const [checking, setChecking] = useState<'answer' | 'unknown' | null>(null);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** 앞서 보낸 답으로 이미 채점돼 있었는지 */
  const [gradedFirst, setGradedFirst] = useState(false);
  const started = useStartTime();
  const requestId = useRequestId();

  const submit = async (value: string) => {
    setChecking(value ? 'answer' : 'unknown');
    onLock(true);
    setError(null);
    try {
      const r = await grade({ item, sessionId, requestId, answer: value, latencyMs: since(started.current) });
      // 응답을 못 받은 답이 서버에는 남아 있었다. 고쳐 낸 답이 아니라 채점된 답을 보인다
      setGradedFirst(r.graded_answer !== undefined && r.graded_answer.trim() !== value.trim());
      // '모르겠어요'면 적다 만 글자도 지운다. 결과 화면에 내 답으로 나온다
      setAnswer(r.graded_answer ?? value);
      setResult(r);
      // '모르겠어요'는 스스로 넘긴 것이라 울리지 않는다
      if (r.is_correct) successHaptic();
      else if ((r.graded_answer ?? value).trim()) softHaptic();
      // 화면 읽기: 정답·오답은 색과 아래쪽 상자로만 보여서 말로도 알린다
      const solution = r.is_correct || !r.correct_answer ? [] : [t.quiz.cloze.correctAnswer(answerWithReading(r.correct_answer, item))];
      AccessibilityInfo.announceForAccessibilityWithOptions([r.is_correct ? t.quiz.correct : t.quiz.wrong, ...solution].join('. '), { queue: true });
    } catch (e) {
      setError(errorMessage(e, t.quiz.gradeFailed));
      onLock(false);
    } finally {
      setChecking(null);
    }
  };

  const ok = result?.is_correct === true;
  const translation = clozeTranslation(item);
  const sentence = item.prompt.sentence ?? '';
  const furigana = useFurigana(item);
  const roomForKeyboard = useRoomForKeyboard();
  return (
    <Page
      top={top}
      showEnd={!!result} // 문장이 길면 정답이 버튼 아래에 가려진다
      footer={
        <>
          {error && <ErrorText>{error}</ErrorText>}
          {result ? (
            <Button title={t.quiz.cloze.nextQuestion} settle onPress={() => onNext({ item, answer, result })} />
          ) : (
            <View style={styles.rateRow}>
              <Button
                title={t.quiz.cloze.dontKnow}
                kind="ghost"
                style={{ flex: 1 }}
                disabled={checking === 'answer'}
                loading={checking === 'unknown'}
                settle
                onPress={() => submit('')}
              />
              <Button
                title={t.common.confirm}
                style={{ flex: 1 }}
                disabled={!answer.trim() || checking === 'unknown'}
                loading={checking === 'answer'}
                onPress={() => submit(answer)}
              />
            </View>
          )}
        </>
      }
    >
      <View style={{ gap: 8 }}>
        <T v="meta" style={{ fontSize: 13 }}>
          {t.quiz.cloze.instruction}
        </T>
        {furigana.parts ? (
          <RubySentence
            units={rubyUnits(furigana.parts, { answer: item.model_answer })}
            label={sentence}
            style={[styles.clozeSentence, { color: c.text }]}
          />
        ) : (
          <T style={[styles.clozeSentence, { color: c.text }]}>{sizedSentence(sentence, item.model_answer)}</T>
        )}
        {/* 문장의 한국어 번역을 빈칸 아래에 작게 */}
        {translation ? (
          <T v="sub">
            {markedParts(translation, item.prompt.translation_marks).map((p, i) =>
              p.mark ? (
                <Text key={i} style={{ fontWeight: '700', color: c.text }}>
                  {p.text}
                </Text>
              ) : (
                p.text
              ),
            )}
          </T>
        ) : null}
        {/* 어느 뜻을 묻는지 (D2) */}
        <T v="caption" style={styles.besideMascot}>{t.quiz.cloze.meaning(item.meaning)}</T>
      </View>
      <View>
        <QuizMascot mood={!result ? 'idle' : ok ? 'right' : 'wrong'} />
        {result ? (
          // 입력 칸은 채점한 뒤에는 밀어 볼 수 없어서 긴 답이 잘린 채로 남는다. 정답과 견주게 다 보이는 상자로 바꾼다
          <View
            style={[styles.answer, { borderColor: c.line, backgroundColor: c.fill }]}
            accessible
            accessibilityLabel={spoken([t.quiz.result.myAnswer, answer.trim() || t.quiz.result.unknown])}
          >
            <T style={[styles.answerText, { color: answer.trim() ? c.text : c.hint }]}>{answer.trim() || t.quiz.result.unknown}</T>
            {ok ? (
              <Pop>
                <Icon name="check" size={22} color={c.success} />
              </Pop>
            ) : (
              <Icon name="close" size={20} color={c.error} />
            )}
          </View>
        ) : (
          <Input
            value={answer}
            onChangeText={setAnswer}
            editable={!checking}
            placeholder={t.quiz.cloze.placeholder}
            accessibilityLabel={t.quiz.result.myAnswer}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus={roomForKeyboard}
            maxLength={500} // 서버가 채점하는 길이
            returnKeyType="done"
            onSubmitEditing={() => answer.trim() && submit(answer)}
            style={{ fontSize: 15, fontWeight: '500', color: c.text }}
          />
        )}
      </View>
      <FuriganaToggle furigana={furigana} />
      {result && (
        <Rise
          style={[
            styles.verdict,
            ok
              ? { backgroundColor: c.successBg, borderColor: c.success }
              : { backgroundColor: c.errorBg, borderColor: c.error },
          ]}
        >
          <T v="item" style={{ color: ok ? c.success : c.error }}>
            {ok ? t.quiz.correct : t.quiz.wrong}
          </T>
          {gradedFirst && <T v="sub">{t.quiz.cloze.gradedFirst}</T>}
          {!ok && result.correct_answer && <T v="sub" style={{ color: c.text }}>{t.quiz.cloze.correctAnswer(answerWithReading(result.correct_answer, item))}</T>}
          {/* 정답이어도 비슷한말로 맞혔으면 연습하는 표현을 알려 준다 */}
          {answer.trim() && result.feedback?.text ? <T v="sub">{result.feedback.text}</T> : null}
          {result.spelling_note && <T v="sub" style={{ color: c.text }}>{t.quiz.cloze.spelling(keepKatakana(result.spelling_note, item.expression))}</T>}
        </Rise>
      )}
    </Page>
  );
}

/** 한자 위에 읽기를 작게 단 문장. RN Text에는 루비가 없어서 조각을 줄바꿈되는 줄에 늘어놓는다 */
function RubySentence({
  units,
  label,
  style,
  center = false,
}: {
  units: RubyUnit[];
  label: string;
  style: StyleProp<TextStyle>;
  center?: boolean;
}) {
  const c = useColors();
  const marked = highlightStyle(c);
  return (
    <View style={[styles.ruby, center && { justifyContent: 'center' }]} accessible accessibilityLabel={label}>
      {units.map((u, i) => (
        <View key={i} style={[styles.rubyUnit, (u.tail ? u.tailMark : u.mark) && units[i + 1]?.mark && styles.rubyJoined]}>
          <View style={[{ alignItems: 'center' }, u.mark && u.tailMark && styles.rubyJoined]}>
            <T v="tiny" style={styles.rubyReading}>{u.reading ?? ' '}</T>
            {/* 읽기가 글자보다 넓어도 형광이 옆 조각과 이어지게 칸을 채운다 */}
            <Text style={[style, u.mark && marked, styles.rubyText]}>{u.text}</Text>
          </View>
          {u.tail ? <Text style={[style, u.tailMark && marked]}>{u.tail}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** 요미가나 켜고 끄기. 켜짐 상태는 빈칸과 플래시카드가 같이 쓴다 */
function FuriganaToggle({ furigana }: { furigana: ReturnType<typeof useFurigana> }) {
  if (!furigana.available) return null;
  return (
    <View style={styles.furiganaRow}>
      <T v="sub">{t.quiz.furigana}</T>
      <Toggle small label={t.quiz.furigana} value={furigana.on} onChange={furigana.toggle} />
    </View>
  );
}

// 6-4 작문 · 제출 후 AI 채점 중에도 다음으로
function Compose({ item, sessionId, top, onNext, onLock }: QProps) {
  const c = useColors();
  const [answer, setAnswer] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [failed, setFailed] = useState(false);
  /** 푸는 사이 지운 표현. 건너뛴 것으로 친다 */
  const [removed, setRemoved] = useState(false);
  // 화면이 짧거나 글씨가 크면 키보드 위에 문제와 입력 칸이 같이 안 들어가 문제 첫 줄이 위로 밀린다.
  //   입력 칸은 쓰는 만큼 커지므로 한 줄 높이로 시작한다
  const { height, fontScale } = useWindowDimensions();
  const short = height / fontScale < 700;
  const roomForKeyboard = useRoomForKeyboard();
  const started = useStartTime();
  const requestId = useRequestId();
  // 결과 화면에서 채점이 끝난 값을 읽도록 같은 객체를 넘긴다
  const outcome = useRef<Outcome | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const [hintUsed, setHintUsed] = useState(false);
  const saved = item.type === 'compose_saved';
  const translation = saved ? composeTranslation(item) : null;
  const situation = saved ? null : composeSituation(item.prompt.instruction ?? '', item.expression);
  const shown = shownReading(item.reading, item.expression);
  const reading = shown ? ` (${shown})` : '';

  const answerText = modelAnswer({ item, result });
  const corrected = correctedAnswer({ item, result, answer });
  // 채점하지 못했으면 맞은 것도 틀린 것도 아니다
  const mood = result?.is_correct ? 'right' : result?.is_correct === false ? 'wrong' : submitted && !result && !failed && !removed ? 'reading' : 'idle';

  // 화면 읽기: 채점이 늦게 끝나도 알린다. 이미 다음 문제로 넘어갔으면 이 화면이 없어서 읽지 않는다
  useEffect(() => {
    if (!result) return;
    // 채점하지 못했으면(null) 울리지 않는다
    if (result.is_correct) successHaptic();
    else if (result.is_correct === false) softHaptic();
    const verdict = result.is_correct === null ? t.quiz.compose.ungraded : result.is_correct ? t.quiz.correct : t.quiz.compose.notQuite;
    AccessibilityInfo.announceForAccessibilityWithOptions([verdict, result.feedback?.text].filter(Boolean).join('. '), { queue: true });
  }, [result]);

  const submit = () => {
    setSubmitted(true);
    onLock(true);
    const latencyMs = since(started.current);
    const o: Outcome = { item, answer, result: null };
    const send = () => {
      setFailed(false);
      o.pending = grade({ item, sessionId, requestId, answer, hintUsed, latencyMs })
        .then((r) => {
          o.result = r;
          setResult(r);
          return r;
        })
        .catch((e) => {
          if (e instanceof UserError) {
            o.resend = undefined;
            setRemoved(true);
          } else setFailed(true);
          return null;
        });
      return o.pending;
    };
    o.resend = send;
    outcome.current = o;
    send();
  };

  return (
    <Page
      top={top}
      footer={
        submitted ? (
          <View style={styles.rateRow}>
            {failed && (
              <Button title={t.common.resend} kind="secondary" style={{ flex: 1 }} onPress={() => outcome.current?.resend?.()} />
            )}
            <Button title={t.common.next} style={{ flex: 1 }} settle onPress={() => outcome.current && onNext(removed ? undefined : outcome.current)} />
          </View>
        ) : (
          <Button title={t.quiz.compose.submit} disabled={!answer.trim()} onPress={submit} />
        )
      }
    >
      <View style={{ gap: 8 }}>
        <T v="meta" style={{ fontSize: 13 }}>
          {translation ? t.quiz.compose.instruction : situation ? t.quiz.compose.situation : t.quiz.compose.free}
        </T>
        {translation || situation ? (
          <T v="heading" style={{ fontSize: 16 }}>
            {translation ? t.quiz.compose.quote(translation) : situation}
          </T>
        ) : null}
        <T v="sub" style={styles.besideMascot}>{t.quiz.compose.meaning(item.meaning)}</T>
        {/* 제출한 뒤에는 아래에 '연습할 표현'이 나온다 */}
        {!submitted && (
          <>
            <Pressable
              onPress={() => {
                setHintOpen(!hintOpen);
                setHintUsed(true);
              }}
              accessibilityRole="button"
              {...a11yState({ expanded: hintOpen })}
              hitSlop={12} // 보이는 높이는 20, 누르는 높이는 44
              style={styles.hintButton}
            >
              <T v="sub">{hintOpen ? t.quiz.compose.hideHint : t.quiz.compose.hint}</T>
              <Icon name={hintOpen ? 'up' : 'down'} size={16} color={c.sub} />
            </Pressable>
            {hintOpen && <T v="sub" style={[styles.besideMascot, { color: c.text, marginTop: -4 }]}>{`${item.expression}${reading}`}</T>}
          </>
        )}
      </View>
      <View>
        <QuizMascot mood={mood} />
        {!submitted ? (
          <Input
            value={answer}
            onChangeText={setAnswer}
            placeholder={t.quiz.compose.placeholder}
            autoCapitalize="sentences"
            autoCorrect={false}
            multiline
            containerStyle={short ? { minHeight: 48 } : undefined}
            autoFocus={roomForKeyboard}
            maxLength={500} // 서버가 채점하는 길이
          />
        ) : (
          <Card tone="fill">
            <T v="text">{answer.trim()}</T>
          </Card>
        )}
      </View>
      {submitted && (
        <>
          <View style={styles.gradeRow}>
            {result?.is_correct && (
              <Pop>
                <Icon name="check" size={22} color={c.success} />
              </Pop>
            )}
            {result ? (
              <T v="item" style={{ color: result.is_correct === null ? c.sub : result.is_correct ? c.success : c.error }}>
                {result.is_correct === null ? t.quiz.compose.ungraded : result.is_correct ? t.quiz.correct : t.quiz.compose.notQuite}
              </T>
            ) : failed || removed ? (
              <T v="body" style={{ fontSize: 13, color: c.error }}>
                {removed ? t.quiz.removed : t.quiz.gradeFailed}
              </T>
            ) : (
              <T v="body" style={{ fontSize: 13 }}>
                {t.quiz.compose.grading}
              </T>
            )}
          </View>
          {result?.feedback?.text ? (
            <Rise>
              <T v="sub">{result.feedback.text}</T>
            </Rise>
          ) : null}
          {!result && !failed && !removed && <T v="caption">{t.quiz.compose.canSkip}</T>}
          {[
            { label: t.quiz.compose.corrected, text: corrected },
            { label: t.quiz.compose.modelAnswer, text: answerText },
          ].map(
            ({ label, text }) =>
              text && (
                <View key={label} style={{ gap: 8 }}>
                  <T v="caption" style={{ fontWeight: '700' }}>
                    {label}
                  </T>
                  <T v="body">{text}</T>
                </View>
              ),
          )}
          <T v="sub">{t.quiz.compose.target(item.expression)}</T>
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  /** 입력창 바로 위 줄. 오른쪽 끝에 마스코트가 앉아 있다 */
  besideMascot: { paddingRight: QUIZ_MASCOT_ROOM },
  clozeSentence: { fontSize: 17, fontWeight: '700', lineHeight: 24 },
  center: { textAlign: 'center' },
  example: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  furiganaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hintButton: { minHeight: 20, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4 },
  gradeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quizCard: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, marginBottom: 8 },
  quizCardScroll: { flex: 1, alignSelf: 'stretch' },
  quizCardBody: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  rateRow: { flexDirection: 'row', gap: 8 },
  ruby: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 },
  rubyReading: { fontSize: 10, lineHeight: 12 },
  rubyText: { alignSelf: 'stretch', textAlign: 'center' },
  rubyUnit: { flexDirection: 'row', alignItems: 'flex-end' },
  // 이어진 형광 사이에 1픽셀 틈이 보이지 않게 겹친다
  rubyJoined: { marginRight: -StyleSheet.hairlineWidth },
  sentence: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  verdict: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 4 },
  /** 채점한 답 — 입력 칸(ui.tsx의 Input)과 같은 크기·여백 */
  answer: { minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  answerText: { flex: 1, fontSize: 15, fontWeight: '500' },
});
