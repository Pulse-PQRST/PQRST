// F6 오늘의 퀴즈 — 플래시카드(자가 평가) · 빈칸 · 작문
//   채점은 정답/오답 2단계, 악센트·띄어쓰기 차이는 정답 + 올바른 표기 표시 (plan.md §2 F6)
//   작문: 스피너 → 결과 아이콘, 버튼은 '다음'만 (6-4) · 결과: "오늘 본 표현 N개 · 만든 문장 N개" (6-5)
//   어느 뜻을 묻는지 힌트(뜻)를 보여준다 (schema.md D2)
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Body, Button, Card, Center, Heading, Small, Sub, Title, useColors } from '@/components/ui';
import { useProfile } from '@/lib/profile';
import {
  completeSession,
  fetchTodayQuiz,
  grade,
  type GradeResult,
  type QuizItem,
  type SessionSummary,
  startSession,
} from '@/lib/quiz';

type Phase =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'error'; message: string }
  | { kind: 'running' }
  | { kind: 'done'; summary: SessionSummary };

export default function Quiz() {
  const insets = useSafeAreaInsets();
  const c = useColors();
  const { refresh: refreshProfile } = useProfile();
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [items, setItems] = useState<QuizItem[]>([]);
  const [index, setIndex] = useState(0);
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const list = await fetchTodayQuiz();
        if (!list.length) return setPhase({ kind: 'empty' });
        setSessionId(await startSession());
        setItems(list);
        setPhase({ kind: 'running' });
      } catch (e) {
        setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
  }, []);

  const next = async () => {
    if (index + 1 < items.length) return setIndex(index + 1);
    try {
      const summary = await completeSession(sessionId!);
      setPhase({ kind: 'done', summary });
      // streak·마지막 학습일이 바뀌면 알림이 다시 예약된다 (오늘 재촉 알림 취소, useNotificationSync)
      refreshProfile();
    } catch (e) {
      setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };

  const closeButton = (
    <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="닫기">
      <Text style={[styles.close, { color: c.sub }]}>✕</Text>
    </Pressable>
  );

  return (
    <View
      style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8, backgroundColor: c.bg }]}
    >
      <View style={styles.top}>
        {closeButton}
        {phase.kind === 'running' && (
          <Small style={{ fontVariant: ['tabular-nums'] }}>
            {index + 1} / {items.length}
          </Small>
        )}
        <View style={{ width: 24 }} />
      </View>

      {phase.kind === 'loading' && (
        <Center>
          <ActivityIndicator />
        </Center>
      )}
      {phase.kind === 'error' && (
        <Center>
          <Sub>{phase.message}</Sub>
        </Center>
      )}
      {phase.kind === 'empty' && (
        <Center>
          <Heading>오늘 복습할 표현이 없어요</Heading>
          <Sub>다른 앱에서 문장을 공유해 표현을 저장해 보세요.</Sub>
          <Button title="닫기" kind="secondary" onPress={() => router.back()} />
        </Center>
      )}
      {phase.kind === 'running' && items[index] && sessionId && (
        <QuestionView key={items[index].quiz_item_id} item={items[index]} sessionId={sessionId} onNext={next} />
      )}
      {phase.kind === 'done' && <Result summary={phase.summary} />}
    </View>
  );
}

/** 문제가 화면에 나온 시각 (latency_ms) — 렌더 중에 Date.now()를 부르지 않게 effect에서 */
function useStartTime() {
  const ref = useRef(0);
  useEffect(() => {
    ref.current = Date.now();
  }, []);
  return ref;
}

function QuestionView({ item, sessionId, onNext }: { item: QuizItem; sessionId: string; onNext: () => void }) {
  if (item.type === 'flashcard') return <Flashcard item={item} sessionId={sessionId} onNext={onNext} />;
  return <Written item={item} sessionId={sessionId} onNext={onNext} />;
}

function Flashcard({ item, sessionId, onNext }: { item: QuizItem; sessionId: string; onNext: () => void }) {
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useStartTime();
  const front = item.prompt.front ?? (item.article ? `${item.article} ${item.expression}` : item.expression);

  const rate = async (r: 1 | 2 | 3 | 4) => {
    setBusy(true);
    try {
      await grade({ item, sessionId, selfRating: r, latencyMs: Date.now() - started.current });
      onNext();
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했어요');
      setBusy(false);
    }
  };

  return (
    <View style={styles.body}>
      <View style={styles.question}>
        <Small>이 표현의 뜻은?</Small>
        <Title style={{ textAlign: 'center' }}>{front}</Title>
        {item.context && <Sub style={{ textAlign: 'center' }}>“{item.context}”</Sub>}
        {revealed && (
          <Card style={{ alignSelf: 'stretch' }}>
            <Heading style={{ textAlign: 'center' }}>{item.prompt.back ?? item.meaning}</Heading>
          </Card>
        )}
      </View>
      {error && <Small style={{ color: '#D70015' }}>{error}</Small>}
      {!revealed ? (
        <Button title="뜻 보기" onPress={() => setRevealed(true)} />
      ) : (
        <View style={styles.rateGrid}>
          <Button title="몰랐어요" kind="secondary" style={styles.rate} onPress={() => rate(1)} disabled={busy} />
          <Button title="헷갈렸어요" kind="secondary" style={styles.rate} onPress={() => rate(2)} disabled={busy} />
          <Button title="알았어요" style={styles.rate} onPress={() => rate(3)} disabled={busy} />
          <Button title="쉬웠어요" kind="secondary" style={styles.rate} onPress={() => rate(4)} disabled={busy} />
        </View>
      )}
    </View>
  );
}

function Written({ item, sessionId, onNext }: { item: QuizItem; sessionId: string; onNext: () => void }) {
  const c = useColors();
  const compose = item.type === 'compose_saved' || item.type === 'compose_ai';
  const [answer, setAnswer] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const started = useStartTime();

  const submit = async (value: string) => {
    setChecking(true);
    setError(null);
    try {
      setResult(await grade({ item, sessionId, answer: value, latencyMs: Date.now() - started.current }));
    } catch (e) {
      setError(e instanceof Error ? e.message : '채점하지 못했어요');
    } finally {
      setChecking(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.body}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View style={styles.question}>
        <Small>{compose ? '문장 만들기' : '빈칸 채우기'}</Small>
        {compose ? (
          <>
            <Heading style={{ textAlign: 'center' }}>{item.prompt.instruction}</Heading>
            {item.prompt.context && <Sub style={{ textAlign: 'center' }}>참고: “{item.prompt.context}”</Sub>}
          </>
        ) : (
          <>
            <Heading style={{ textAlign: 'center' }}>{item.prompt.sentence}</Heading>
            {item.prompt.translation ? <Sub style={{ textAlign: 'center' }}>{item.prompt.translation}</Sub> : null}
          </>
        )}
        {/* 어느 뜻을 묻는지 (D2) */}
        <Small>힌트: {item.prompt.hint ?? item.meaning}</Small>
      </View>

      <TextInput
        value={answer}
        onChangeText={setAnswer}
        editable={!result && !checking}
        placeholder={compose ? '문장을 써 주세요' : '빈칸에 들어갈 말'}
        placeholderTextColor={c.sub}
        autoCapitalize="none"
        autoCorrect={false}
        multiline={compose}
        style={[styles.answer, { color: c.text, borderColor: c.border, minHeight: compose ? 100 : 50 }]}
        onSubmitEditing={() => !compose && answer.trim() && submit(answer)}
      />

      {error && <Small style={{ color: c.danger }}>{error}</Small>}

      {checking && <ActivityIndicator size="large" />}

      {result && (
        <Card>
          <Text style={[styles.icon, { color: result.is_correct ? c.success : c.danger }]}>
            {result.is_correct ? '○' : '✕'}
          </Text>
          {result.spelling_note && <Body>올바른 표기: {result.spelling_note}</Body>}
          {!result.is_correct && result.correct_answer && !compose && <Body>정답: {result.correct_answer}</Body>}
          {result.feedback?.text ? <Sub>{result.feedback.text}</Sub> : null}
          {compose && result.feedback?.corrected && result.feedback.corrected !== answer.trim() && (
            <Body>고친 문장: {result.feedback.corrected}</Body>
          )}
          {compose && !result.is_correct && result.correct_answer && <Sub>예시: {result.correct_answer}</Sub>}
        </Card>
      )}

      {result ? (
        <Button title="다음" onPress={onNext} />
      ) : (
        !checking && (
          <View style={styles.twoButtons}>
            <Button title="모르겠어요" kind="secondary" style={{ flex: 1 }} onPress={() => submit('')} />
            <Button title="확인" style={{ flex: 1 }} disabled={!answer.trim()} onPress={() => submit(answer)} />
          </View>
        )
      )}
    </ScrollView>
  );
}

function Result({ summary }: { summary: SessionSummary }) {
  const c = useColors();
  return (
    <Center>
      <Text style={[styles.streak, { color: c.text }]}>{summary.streak_days}</Text>
      <Sub>일 연속</Sub>
      <Heading style={{ textAlign: 'center', marginTop: 12 }}>
        오늘 본 표현 {summary.seen_count}개 · 만든 문장 {summary.composed_count}개
      </Heading>
      <Button title="완료" onPress={() => router.back()} style={{ alignSelf: 'stretch', marginTop: 24 }} />
    </Center>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 36 },
  close: { fontSize: 22 },
  body: { flexGrow: 1, gap: 16, paddingVertical: 12 },
  question: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, minHeight: 220 },
  rateGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  rate: { flexBasis: '47%', flexGrow: 1 },
  answer: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, fontSize: 17 },
  icon: { fontSize: 40, textAlign: 'center', fontWeight: '700' },
  twoButtons: { flexDirection: 'row', gap: 10 },
  streak: { fontSize: 64, fontWeight: '800' },
});
