// F6 오늘의 퀴즈 (Figma 6-1 ~ 6-5)
//   TopBar '오늘의 퀴즈' + '건너뛰기' · 진행 막대 + 'n / N'
//   플래시카드: 앞(외국어 → 한국어 · n회째 학습, 예문 속 대상 표현 굵게+밑줄 D2) → 뒤 → 다시·어려움·쉬움
//   빈칸: 앱에서 바로 채점(/grade 규칙) → 정답 초록 / 오답 빨강 · '다음 문제'
//   작문: 제출 → Haiku(low) 채점을 기다리지 않고 '다음'. 결과는 결과 화면에 붙는다
//   결과: '오늘 푼 문제 N개 · 만든 문장 N개' + 오늘 목표(하루 문제 개수) 달성 여부 + 틀린 문제·작문 피드백 + 오늘 본 표현
//         남은 문제가 있으면 '한 세트 더 풀기', 없으면 '추가 학습하기'(기한 전 카드도, ?mode=extra) / 홈으로
//   streak은 오늘 목표를 채워야 이어짐 (complete_quiz_session, v4)
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import {
  Button,
  Card,
  Center,
  Chip,
  ErrorText,
  Icon,
  Input,
  ListItem,
  Page,
  ProgressBar,
  SectionLabel,
  T,
  TopBar,
  useColors,
} from '@/components/ui';
import { usePrefs } from '@/lib/prefs';
import { useProfile } from '@/lib/profile';
import {
  clozeTranslation,
  completeSession,
  fetchExtraQuiz,
  fetchReps,
  fetchTodayQuiz,
  grade,
  type GradeResult,
  type QuizItem,
  expressionIdsBySense,
  type SessionSummary,
  startSession,
} from '@/lib/quiz';
import { errorMessage } from '@/lib/errors';
import { withArticle } from '@/lib/lang';
import { ask } from '@/lib/ask';

type Outcome = {
  item: QuizItem;
  answer: string | null;
  rating?: 1 | 2 | 3 | 4;
  result: GradeResult | null; // 작문은 채점이 끝나면 채워짐
  pending?: Promise<GradeResult | null>;
};

type Phase =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'error'; message: string }
  | { kind: 'running' }
  | { kind: 'finishing' }
  | { kind: 'done'; outcomes: Outcome[]; summary: SessionSummary | null };

type Mode = 'today' | 'extra';

type Prepared =
  | { kind: 'ready'; items: QuizItem[]; reps: Record<string, number>; sessionId: string }
  | { kind: 'empty' }
  | { kind: 'error'; message: string };

async function prepare(size: number, mode: Mode): Promise<Prepared> {
  try {
    const items = await (mode === 'extra' ? fetchExtraQuiz(size) : fetchTodayQuiz(size));
    if (!items.length) return { kind: 'empty' };
    const [sessionId, reps] = await Promise.all([
      startSession(),
      fetchReps(items.map((i) => i.card_id)).catch(() => ({})),
    ]);
    return { kind: 'ready', items, reps, sessionId };
  } catch (e) {
    return { kind: 'error', message: errorMessage(e) };
  }
}

export default function Quiz() {
  const c = useColors();
  const { prefs } = usePrefs();
  const { refresh: refreshProfile } = useProfile();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === 'extra' ? 'extra' : 'today');
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [items, setItems] = useState<QuizItem[]>([]);
  const [reps, setReps] = useState<Record<string, number>>({});
  const [index, setIndex] = useState(0);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const outcomes = useRef<Outcome[]>([]);

  const apply = useCallback((p: Prepared) => {
    if (p.kind !== 'ready') return setPhase(p);
    setSessionId(p.sessionId);
    setReps(p.reps);
    setItems(p.items);
    setPhase({ kind: 'running' });
  }, []);

  // 처음 한 번 (mode·출제량이 바뀌어도 진행 중인 세트를 다시 받지 않음 — 다음 세트는 again)
  const [initial] = useState(() => ({ size: prefs.quizSize, mode }));
  useEffect(() => {
    prepare(initial.size, initial.mode).then(apply);
  }, [initial, apply]);

  const again = (next: Mode) => {
    outcomes.current = [];
    setIndex(0);
    setMode(next);
    setPhase({ kind: 'loading' });
    prepare(prefs.quizSize, next).then(apply);
  };

  const next = async (outcome?: Outcome) => {
    if (outcome) outcomes.current.push(outcome);
    if (index + 1 < items.length) return setIndex(index + 1);
    setPhase({ kind: 'finishing' });
    try {
      // 작문 채점이 다 끝난 뒤 세션을 닫는다 (review_logs가 있어야 집계됨)
      await Promise.allSettled(outcomes.current.map((o) => o.pending));
      const summary = sessionId ? await completeSession(sessionId) : null;
      refreshProfile(); // streak·마지막 학습일 → 알림 다시 예약 (오늘 목표를 채웠으면 남은 알림 취소)
      setPhase({ kind: 'done', outcomes: [...outcomes.current], summary });
    } catch (e) {
      setPhase({ kind: 'error', message: errorMessage(e) });
    }
  };

  const running = phase.kind === 'running' && items[index] && sessionId;
  // 중간에 나가면 확인. 푼 문제는 이미 채점·저장됨, 세션은 완료로 치지 않음(H4 정의)
  const leave = async () => {
    if (running && outcomes.current.length > 0) {
      const ok = await ask('그만할까요?', '푼 문제는 저장돼요.', '그만하기', { cancel: '계속 풀기' });
      if (!ok) return;
    }
    router.back();
  };
  const top = (
    <TopBar
      title={mode === 'extra' ? '추가 학습' : '오늘의 퀴즈'}
      onBack={leave}
      right={running ? { label: '건너뛰기', onPress: () => next() } : undefined}
    />
  );

  if (phase.kind === 'done')
    return <Result outcomes={phase.outcomes} summary={phase.summary} mode={mode} top={top} onAgain={again} />;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {top}
      {running ? (
        <>
          <View style={styles.progress}>
            <ProgressBar value={(index + 1) / items.length} />
            <T v="meta" style={{ fontVariant: ['tabular-nums'] }}>
              {index + 1} / {items.length}
            </T>
          </View>
          <QuestionView
            key={items[index].quiz_item_id}
            item={items[index]}
            reps={reps[items[index].card_id] ?? 0}
            sessionId={sessionId!}
            onNext={next}
          />
        </>
      ) : (
        <Center>
          {(phase.kind === 'loading' || phase.kind === 'finishing') && <ActivityIndicator />}
          {phase.kind === 'finishing' && <T v="sub">결과를 모으고 있어요</T>}
          {phase.kind === 'error' && <ErrorText>{phase.message}</ErrorText>}
          {phase.kind === 'empty' &&
            (mode === 'extra' ? (
              <>
                <T v="heading">더 학습할 표현이 없어요</T>
                <T v="sub">표현을 더 저장하면 추가로 학습할 수 있어요.</T>
              </>
            ) : (
              <>
                <T v="heading">오늘 복습할 표현이 없어요</T>
                <T v="sub">다른 앱에서 문장을 공유해 표현을 저장해 보세요.</T>
              </>
            ))}
        </Center>
      )}
    </View>
  );
}

const since = (t: number) => Date.now() - t;

const isCompose = (item: QuizItem) => item.type === 'compose_saved' || item.type === 'compose_ai';

/** 문제가 화면에 나온 시각 (latency_ms) */
function useStartTime() {
  const ref = useRef(0);
  useEffect(() => {
    ref.current = Date.now();
  }, []);
  return ref;
}

type QProps = { item: QuizItem; reps: number; sessionId: string; onNext: (o: Outcome) => void };

function QuestionView(props: QProps) {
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

  const rate = async (r: 1 | 2 | 3) => {
    setBusy(true);
    try {
      const result = await grade({ item, sessionId, selfRating: r, latencyMs: since(started.current) });
      onNext({ item, answer: null, rating: r, result });
    } catch (e) {
      setError(errorMessage(e, '저장하지 못했어요'));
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
                  [1, '다시'],
                  [2, '어려움'],
                  [3, '쉬움'],
                ] as const
              ).map(([r, label]) => (
                <Button key={r} title={label} kind="secondary" style={{ flex: 1 }} disabled={busy} onPress={() => rate(r)} />
              ))}
            </View>
          ) : (
            <Button title="뒤집기" onPress={() => setFlipped(true)} />
          )}
        </>
      }
    >
      <Card style={styles.quizCard}>
        {!flipped ? (
          <>
            <T v="meta">외국어 → 한국어 · {reps + 1}회째 학습</T>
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
      setError(errorMessage(e, '채점하지 못했어요'));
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
            <Button title="다음 문제" onPress={() => onNext({ item, answer, result })} />
          ) : (
            <View style={styles.rateRow}>
              <Button title="모르겠어요" kind="ghost" style={{ flex: 1 }} disabled={checking} onPress={() => submit('')} />
              <Button
                title="확인"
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
          빈칸을 채워보세요
        </T>
        <T style={[styles.clozeSentence, { color: c.text }]}>{item.prompt.sentence}</T>
        {/* 문장 한국어 번역 — 빈칸 아래 보조 글 (12/17) */}
        {translation ? <T v="sub">{translation}</T> : null}
        {/* 어느 뜻을 묻는지 (D2) */}
        <T v="caption">힌트: {item.prompt.hint ?? item.meaning}</T>
      </View>
      <Input
        value={answer}
        onChangeText={setAnswer}
        editable={!result && !checking}
        placeholder="빈칸에 들어갈 말"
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
            {ok ? '정답' : '오답'}
          </T>
          {!ok && result.correct_answer && <T v="sub" style={{ color: c.text }}>정답: {result.correct_answer}</T>}
          {result.spelling_note && <T v="sub" style={{ color: c.text }}>올바른 표기: {result.spelling_note}</T>}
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
          <Button title="다음" onPress={() => outcome.current && onNext(outcome.current)} />
        ) : (
          <Button title="제출" disabled={!answer.trim()} onPress={submit} />
        )
      }
    >
      <View style={{ gap: 8 }}>
        <T v="meta" style={{ fontSize: 13 }}>
          이 뜻이 되도록 써보세요
        </T>
        <T v="heading" style={{ fontSize: 16 }}>
          {item.prompt.instruction}
        </T>
        {item.prompt.context ? <T v="caption">참고: “{item.prompt.context}”</T> : null}
      </View>
      {!submitted ? (
        <Input
          value={answer}
          onChangeText={setAnswer}
          placeholder="문장을 써 주세요"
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
                {result.is_correct ? '정답' : '아쉬워요'}
              </T>
            ) : failed ? (
              <T v="body" style={{ fontSize: 13, color: c.error }}>
                채점하지 못했어요 · 모범 답안을 참고해 주세요
              </T>
            ) : (
              <>
                <T v="body" style={{ fontSize: 13 }}>
                  AI 채점 중…
                </T>
                <Chip label="확인 중" />
              </>
            )}
          </View>
          {result?.feedback?.text ? <T v="sub">{result.feedback.text}</T> : null}
          {!result && !failed && <T v="caption">기다리지 않고 다음 문제로 넘어갈 수 있어요. 결과는 결과 화면에 붙어요.</T>}
          {(item.model_answer || result?.correct_answer) && (
            <View style={{ gap: 8 }}>
              <T v="caption" style={{ fontWeight: '700' }}>
                모범 답안
              </T>
              <T v="body">{result?.feedback?.corrected ?? item.model_answer ?? result?.correct_answer}</T>
            </View>
          )}
          <T v="sub">출제 의도: {item.expression}</T>
        </>
      )}
    </Page>
  );
}

// 6-5 퀴즈 완료 · 결과
function Result({
  outcomes,
  summary,
  mode,
  top,
  onAgain,
}: {
  outcomes: Outcome[];
  summary: SessionSummary | null;
  mode: Mode;
  top: ReactNode;
  onAgain: (mode: Mode) => void;
}) {
  const c = useColors();
  // 다음 세트: 오늘 남은 문제가 있으면 '한 세트 더 풀기', 없으면 기한 전 카드라도 있을 때 '추가 학습하기'. 확인 전·실패면 숨김
  const [next, setNext] = useState<Mode | null>(null);
  useEffect(() => {
    (async () => {
      if ((await fetchTodayQuiz(1)).length) return setNext('today');
      if ((await fetchExtraQuiz(1)).length) return setNext('extra');
      setNext(null);
    })().catch(() => setNext(null));
  }, []);
  // 플래시카드는 '다시'(1)만 틀린 문제. '어려움'은 기억은 한 것
  const correct = (o: Outcome) => (o.rating ? o.rating >= 2 : o.result?.is_correct === true);
  const rateLabel: Record<number, string> = { 1: '다시', 2: '어려움', 3: '쉬움', 4: '쉬움' };
  // 정답·오답 수 대신 '오늘 푼 문제 N개 · 만든 문장 N개' (12/17: 뜻 개수 대신 푼 문제 수, 오늘 모든 세션 합)
  const seen = outcomes.filter((o, i) => outcomes.findIndex((x) => x.item.sense_id === o.item.sense_id) === i);
  const written = outcomes.filter((o) => isCompose(o.item) && (o.answer ?? '').trim()).length;
  const solvedHere = outcomes.filter((o) => o.rating || o.result || o.pending).length;
  const solved = summary?.solved_today ?? solvedHere;
  const goal = summary?.goal ?? null;
  const [exprIds, setExprIds] = useState<Record<string, string>>({});
  useEffect(() => {
    expressionIdsBySense(seen.map((o) => o.item.sense_id))
      .then(setExprIds)
      .catch(() => setExprIds({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const review = outcomes.filter((o) => !correct(o) || (isCompose(o.item) && o.result?.feedback?.text));

  return (
    // 덩어리 구분은 간격(32) + 섹션 제목. 구분선·블록 안 씀
    <Page
      top={top}
      contentStyle={{ gap: 32 }}
      footer={
        <>
          {next && <Button title={next === 'today' ? '한 세트 더 풀기' : '추가 학습하기'} onPress={() => onAgain(next)} />}
          <Button title="홈으로" kind={next ? 'secondary' : 'primary'} onPress={() => router.back()} />
        </>
      }
    >
      <View style={{ gap: 16 }}>
        <View style={[styles.celebrate, { backgroundColor: c.fill }]}>
          <Icon name="check" size={56} color={c.success} />
        </View>
        <View style={{ gap: 8 }}>
          <T v="display">{mode === 'extra' ? '추가 학습 끝!' : '오늘 퀴즈 끝!'}</T>
          <T v="text" style={{ color: c.sub }}>
            오늘 푼 문제 {solved}개 · 만든 문장 {written}개
          </T>
          {summary?.goal_met === true && (
            <T v="text" style={{ color: c.success, fontWeight: '700' }}>
              오늘 목표 달성 · 연속 {summary.streak_days}일
            </T>
          )}
          {summary?.goal_met === false && goal !== null && (
            <T v="text">
              오늘 목표({goal}문제)까지 {Math.max(0, goal - solved)}문제 남았어요 · 남은 복습이나 추가 학습으로 채우면 연속 학습이 이어져요
            </T>
          )}
        </View>
      </View>
      {review.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionLabel>틀린 문제 · 작문 피드백</SectionLabel>
          {review.map((o, i) => (
            <ReviewRow
              key={o.item.quiz_item_id}
              o={o}
              wrong={!correct(o)}
              rateLabel={o.rating ? rateLabel[o.rating] : undefined}
              divider={i < review.length - 1}
            />
          ))}
        </View>
      )}
      {seen.length > 0 && (
        <View style={{ gap: 8 }}>
          <SectionLabel>오늘 본 표현</SectionLabel>
          {seen.map((o, i) => {
            const id = exprIds[o.item.sense_id];
            return (
              <ListItem
                key={o.item.sense_id}
                title={o.item.expression}
                sub={o.item.meaning}
                divider={i < seen.length - 1}
                onPress={
                  id
                    ? () => {
                        router.back(); // 퀴즈는 전체 화면 모달이라 닫고 상세로
                        router.push({ pathname: '/expression/[id]', params: { id } });
                      }
                    : undefined
                }
              />
            );
          })}
        </View>
      )}
    </Page>
  );
}

// 틀린 문제·작문 피드백 한 줄
//   1줄: 표현 + 유형 태그 · 오답/피드백 / 2줄: 뜻(같은 표현의 어느 뜻인지) / 그 아래 '라벨 | 값' 줄들
//   값은 라벨 오른쪽 칸 안에서만 줄바꿈 → 길어져도 라벨과 섞이지 않음
function ReviewRow({ o, wrong, rateLabel, divider }: { o: Outcome; wrong: boolean; rateLabel?: string; divider: boolean }) {
  const c = useColors();
  const compose = isCompose(o.item);
  const type = o.rating ? '플래시카드' : compose ? '작문' : '빈칸';
  const rows: { label: string; value: string; tone?: 'error' | 'success' | 'sub' }[] = o.rating
    ? [{ label: '내 선택', value: rateLabel ?? '', tone: 'error' }]
    : compose
      ? [
          { label: '내 문장', value: o.answer?.trim() || '(비움)', tone: 'sub' },
          { label: '피드백', value: o.result?.feedback?.text ?? (o.result ? '' : '채점 결과를 받지 못했어요') },
        ]
      : [
          { label: '내 답', value: o.answer?.trim() || '(모름)', tone: 'error' },
          { label: '정답', value: o.result?.correct_answer ?? o.item.expression, tone: 'success' },
        ];
  const toneColor = { error: c.error, success: c.success, sub: c.sub } as const;
  return (
    <View
      style={[
        styles.reviewRow,
        divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
      ]}
      accessible
    >
      <View style={styles.reviewHead}>
        <T v="item" style={{ flexShrink: 1 }}>
          {o.item.expression}
        </T>
        <View style={[styles.typeTag, { backgroundColor: c.fill }]}>
          <T v="tiny" style={{ color: c.sub }}>
            {type}
          </T>
        </View>
        <View style={{ flex: 1 }} />
        <T v="meta" style={{ color: wrong ? c.error : c.sub }}>
          {wrong ? '오답' : '피드백'}
        </T>
      </View>
      {o.item.meaning ? <T v="sub">{o.item.meaning}</T> : null}
      {rows
        .filter((r) => r.value)
        .map((r) => (
          <View key={r.label} style={styles.reviewLine}>
            <T v="caption" style={styles.reviewLabel}>
              {r.label}
            </T>
            <T
              v="text"
              style={[{ flex: 1 }, r.tone && { color: toneColor[r.tone] }, r.tone === 'success' && { fontWeight: '700' }]}
            >
              {r.value}
            </T>
          </View>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  reviewRow: { paddingVertical: 14, gap: 6 },
  reviewHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  typeTag: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  reviewLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  reviewLabel: { width: 44, lineHeight: 19 },
  progress: { paddingHorizontal: 20, paddingTop: 16, gap: 8 },
  quizCard: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, marginBottom: 8 },
  big: { fontSize: 36, fontWeight: '700', lineHeight: 44, textAlign: 'center' },
  sentence: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  example: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  clozeSentence: { fontSize: 17, fontWeight: '700', lineHeight: 24 },
  verdict: { borderWidth: 1, borderRadius: 12, padding: 16, gap: 4 },
  rateRow: { flexDirection: 'row', gap: 8 },
  gradeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  celebrate: { height: 140, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
