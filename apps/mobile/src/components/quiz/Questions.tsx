// 문제 한 개 화면 (Figma 6-1 ~ 6-4)
//   플래시카드: 앞(외국어 → 한국어 · n회째 학습, 예문 속 표현 굵게+밑줄) → 뒤집기 → 다시·어려움·쉬움
//     다시(1)=FSRS Again: 기록하고 이번 세트 맨 뒤에 같은 카드를 다시 붙인다 (quiz.tsx) → 오늘 한 번 더 봄
//     어려움(2)=Hard · 쉬움(3)=Good: 다음 날짜는 FSRS가 정함
//   빈칸: 바로 채점(/grade) → 정답 초록·오답 빨강. 문장 아래에 한국어 번역
//   작문: 제출하면 AI 채점을 기다리지 않고 '다음'. 채점 결과는 결과 화면에 붙는다
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Card, Chip, ErrorText, Icon, Input, Page, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/errors';
import { withArticle } from '@/lib/lang';
import { clozeTranslation, grade, type GradeResult } from '@/lib/quiz';

import { type Outcome, type QProps, since, isCompose, useStartTime } from './model';

export function QuestionView(props: QProps) {
  if (props.item.type === 'flashcard') return <Flashcard {...props} />;
  if (isCompose(props.item)) return <Compose {...props} />;
  return <Cloze {...props} />;
}

/** 예문 속 대상 표현을 굵게 + 밑줄 (D2) */
function Highlighted({ sentence, target, style }: { sentence: string; target: string; style?: object }) {
  const c = useColors();
  const i = target ? sentence.toLowerCase().indexOf(target.toLowerCase()) : -1;
  if (i < 0) return <Text style={style}>{sentence}</Text>;
  return (
    <Text style={style}>
      {sentence.slice(0, i)}
      <Text style={{ fontWeight: '700', textDecorationLine: 'underline', color: c.text }}>
        {sentence.slice(i, i + target.length)}
      </Text>
      {sentence.slice(i + target.length)}
    </Text>
  );
}

// 6-1 · 6-2
function Flashcard({ item, reps, sessionId, onNext }: QProps) {
  const c = useColors();
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useStartTime();
  const front = item.prompt.front ?? withArticle(item.expression, item.grammar ?? (item.article ? { article: item.article } : null));
  const reading = item.prompt.reading ?? item.reading ?? null;
  // 앞면 예문: 저장 문맥이 있으면 그것, 없으면 저장 뒤 만든 AI 예문
  const frontSentence = item.context ?? item.prompt.example ?? null;
  const sentenceTranslation = item.context ? item.context_translation : item.prompt.example_translation;

  // 어느 버튼이든 채점(review_logs)은 보낸다. '다시'를 세트 뒤에 붙이는 건 onNext를 받은 quiz.tsx
  const rate = async (r: 1 | 2 | 3) => {
    setBusy(true);
    try {
      const result = await grade({ item, sessionId, selfRating: r, latencyMs: since(started.current) });
      onNext({ item, answer: null, rating: r, result });
    } catch (e) {
      setError(errorMessage(e, t.errors.saveFailed));
      setBusy(false);
    }
  };

  return (
    <Page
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
                <Button key={r} title={label} kind="secondary" style={{ flex: 1 }} disabled={busy} onPress={() => rate(r)} />
              ))}
            </View>
          ) : (
            <Button title={t.quiz.flashcard.flip} onPress={() => setFlipped(true)} />
          )}
        </>
      }
    >
      <Card style={styles.quizCard}>
        {!flipped ? (
          <>
            <T v="meta">{t.quiz.flashcard.direction(reps + 1)}</T>
            <T style={[styles.big, { color: c.text }]}>{front}</T>
            {frontSentence && (
              <Highlighted
                sentence={frontSentence}
                target={item.expression}
                style={[styles.sentence, { color: c.sub }]}
              />
            )}
          </>
        ) : (
          <>
            <T v="heading" style={{ color: c.sub, fontSize: 20 }}>
              {front}
            </T>
            {reading && <T v="sub">{reading}</T>}
            <T style={[styles.big, { color: c.text }]}>{item.prompt.back ?? item.meaning}</T>
            {frontSentence && (
              <Highlighted sentence={frontSentence} target={item.expression} style={[styles.example, { color: c.text }]} />
            )}
            {sentenceTranslation && <T v="caption">{sentenceTranslation}</T>}
            {item.tip && <T v="caption">{item.tip}</T>}
          </>
        )}
      </Card>
    </Page>
  );
}

// 6-3 빈칸 단답형 · 즉시 채점
function Cloze({ item, sessionId, onNext }: QProps) {
  const c = useColors();
  const [answer, setAnswer] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useStartTime();

  const submit = async (value: string) => {
    setChecking(true);
    setError(null);
    try {
      setResult(await grade({ item, sessionId, answer: value, latencyMs: since(started.current) }));
    } catch (e) {
      setError(errorMessage(e, t.quiz.gradeFailed));
    } finally {
      setChecking(false);
    }
  };

  const ok = result?.is_correct === true;
  const translation = clozeTranslation(item);
  return (
    <Page
      footer={
        <>
          {error && <ErrorText>{error}</ErrorText>}
          {result ? (
            <Button title={t.quiz.cloze.nextQuestion} onPress={() => onNext({ item, answer, result })} />
          ) : (
            <View style={styles.rateRow}>
              <Button title={t.quiz.cloze.dontKnow} kind="ghost" style={{ flex: 1 }} disabled={checking} onPress={() => submit('')} />
              <Button
                title={t.common.confirm}
                style={{ flex: 1 }}
                disabled={!answer.trim()}
                loading={checking}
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
        <T style={[styles.clozeSentence, { color: c.text }]}>{item.prompt.sentence}</T>
        {/* 문장의 한국어 번역을 빈칸 아래에 작게 */}
        {translation ? <T v="sub">{translation}</T> : null}
        {/* 어느 뜻을 묻는지 (D2) */}
        <T v="caption">{t.quiz.cloze.hint(item.prompt.hint ?? item.meaning)}</T>
      </View>
      <Input
        value={answer}
        onChangeText={setAnswer}
        editable={!result && !checking}
        placeholder={t.quiz.cloze.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={() => answer.trim() && !result && submit(answer)}
        containerStyle={result ? { backgroundColor: c.divider } : undefined}
        style={{ fontSize: 15, fontWeight: '500', color: c.text }}
        right={result ? <View style={{ paddingHorizontal: 12 }}>
          <Icon name={ok ? 'check' : 'close'} size={20} color={ok ? c.success : c.error} />
        </View> : undefined}
      />
      {result && (
        <View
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
          {!ok && result.correct_answer && <T v="sub" style={{ color: c.text }}>{t.quiz.cloze.correctAnswer(result.correct_answer)}</T>}
          {result.spelling_note && <T v="sub" style={{ color: c.text }}>{t.quiz.cloze.spelling(result.spelling_note)}</T>}
        </View>
      )}
    </Page>
  );
}

// 6-4 작문 · 제출 후 AI 채점 중에도 다음으로
function Compose({ item, sessionId, onNext }: QProps) {
  const c = useColors();
  const [answer, setAnswer] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [failed, setFailed] = useState(false);
  const started = useStartTime();
  // 결과 화면에서 채점이 끝난 값을 읽도록 같은 객체를 넘긴다
  const outcome = useRef<Outcome | null>(null);

  const submit = () => {
    setSubmitted(true);
    const o: Outcome = { item, answer, result: null };
    o.pending = grade({ item, sessionId, answer, latencyMs: since(started.current) })
      .then((r) => {
        o.result = r;
        setResult(r);
        return r;
      })
      .catch(() => {
        setFailed(true);
        return null;
      });
    outcome.current = o;
  };

  return (
    <Page
      footer={
        submitted ? (
          <Button title={t.common.next} onPress={() => outcome.current && onNext(outcome.current)} />
        ) : (
          <Button title={t.quiz.compose.submit} disabled={!answer.trim()} onPress={submit} />
        )
      }
    >
      <View style={{ gap: 8 }}>
        <T v="meta" style={{ fontSize: 13 }}>
          {t.quiz.compose.instruction}
        </T>
        <T v="heading" style={{ fontSize: 16 }}>
          {item.prompt.instruction}
        </T>
        {item.prompt.context ? <T v="caption">{t.quiz.compose.context(item.prompt.context)}</T> : null}
      </View>
      {!submitted ? (
        <Input
          value={answer}
          onChangeText={setAnswer}
          placeholder={t.quiz.compose.placeholder}
          autoCapitalize="sentences"
          autoCorrect={false}
          multiline
          autoFocus
        />
      ) : (
        <>
          <Card tone="fill">
            <T v="text">{answer}</T>
          </Card>
          <View style={styles.gradeRow}>
            {result ? (
              <T v="item" style={{ color: result.is_correct ? c.success : c.error }}>
                {result.is_correct ? t.quiz.correct : t.quiz.compose.notQuite}
              </T>
            ) : failed ? (
              <T v="body" style={{ fontSize: 13, color: c.error }}>
                {t.quiz.compose.gradeFailed}
              </T>
            ) : (
              <>
                <T v="body" style={{ fontSize: 13 }}>
                  {t.quiz.compose.grading}
                </T>
                <Chip label={t.quiz.compose.checking} />
              </>
            )}
          </View>
          {result?.feedback?.text ? <T v="sub">{result.feedback.text}</T> : null}
          {!result && !failed && <T v="caption">{t.quiz.compose.canSkip}</T>}
          {(item.model_answer || result?.correct_answer) && (
            <View style={{ gap: 8 }}>
              <T v="caption" style={{ fontWeight: '700' }}>
                {t.quiz.compose.modelAnswer}
              </T>
              <T v="body">{result?.feedback?.corrected ?? item.model_answer ?? result?.correct_answer}</T>
            </View>
          )}
          <T v="sub">{t.quiz.compose.target(item.expression)}</T>
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  big: { fontSize: 36, fontWeight: '700', lineHeight: 44, textAlign: 'center' },
  clozeSentence: { fontSize: 17, fontWeight: '700', lineHeight: 24 },
  example: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  gradeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  quizCard: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, marginBottom: 8 },
  rateRow: { flexDirection: 'row', gap: 8 },
  sentence: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  verdict: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 4 },
});
