// F5 검토 상세 — 5-2 표현 고르기 · 5-3 뜻 고르기 · 5-4 직접 입력 · F7 7-2 재저장 안내
//   기본 선택: 추천 표현만, 그 안에서 원문에서 쓰인 뜻만 (plan.md §2 F5)
//   쉬운 단어는 접어 두고 펼치기 · 저장 → /confirm → 결과(새 표현 / 새 뜻이 추가됐어요 / 이미 저장된 표현이에요.)
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Body, Button, Card, Center, Check, Heading, Row, Small, Sub, useColors } from '@/components/ui';
import { useInbox } from '@/lib/inbox';
import {
  type Candidate,
  type Capture,
  type ConfirmItem,
  confirm,
  errorText,
  expressionIdOfSense,
  fetchCapture,
  fetchContexts,
  imageUrl,
  inboxState,
  markReviewed,
  retryAnalysis,
  type Selection,
} from '@/lib/review';

interface SenseDraft {
  key: string;
  meaning: string;
  original: string;
  index: number | null;
  matched: string | null;
  inContext: boolean;
  checked: boolean;
}

interface Draft {
  key: string;
  candidateId: string | null;
  checked: boolean;
  expanded: boolean;
  expression: string;
  originalExpression: string;
  baseForm: string | null;
  cefr: string | null;
  article: string | null;
  isEasy: boolean;
  contextSentence: string | null;
  senses: SenseDraft[];
}

function toDraft(c: Candidate): Draft {
  return {
    key: c.id,
    candidateId: c.id,
    checked: c.recommended,
    expanded: false,
    expression: c.expression,
    originalExpression: c.expression,
    baseForm: c.base_form,
    cefr: c.cefr_level,
    article: c.article,
    isEasy: c.is_easy,
    contextSentence: c.context_sentence,
    senses: c.senses.map((s, i) => ({
      key: `${c.id}:${i}`,
      meaning: s.meaning,
      original: s.meaning,
      index: i,
      matched: s.matched_sense_id,
      inContext: s.in_context,
      checked: s.in_context,
    })),
  };
}

function toSelection(d: Draft): Selection {
  const edited = d.expression.trim() !== d.originalExpression || d.senses.some((s) => s.meaning.trim() !== s.original);
  return {
    candidate_id: d.candidateId,
    expression: d.expression.trim(),
    // 표현을 고쳤으면 AI의 기본형은 버린다 (고친 표현으로 norm_key)
    base_form: d.expression.trim() !== d.originalExpression ? null : d.baseForm,
    context_sentence: d.contextSentence,
    edited,
    senses: d.senses
      .filter((s) => s.checked && s.meaning.trim())
      .map((s) => ({
        meaning: s.meaning.trim(),
        index: s.index,
        // 뜻을 고쳤으면 기존 뜻과 같다고 보지 않는다
        matched_sense_id: s.meaning.trim() === s.original ? s.matched : null,
      })),
  };
}

export default function CaptureDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { refresh: refreshInbox } = useInbox();
  const [capture, setCapture] = useState<Capture | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchCapture(id)
        .then(setCapture)
        .catch((e) => setError(e instanceof Error ? e.message : String(e))),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  // 분석 중이면 3초마다 다시
  const state = capture ? inboxState(capture) : null;
  useEffect(() => {
    if (state !== 'analyzing') return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [state, load]);

  const close = async (reviewed: boolean) => {
    if (reviewed && capture) await markReviewed(capture.id).catch(() => {});
    refreshInbox();
    router.back();
  };

  if (error)
    return (
      <Center>
        <Sub>{error}</Sub>
      </Center>
    );
  if (capture === undefined)
    return (
      <Center>
        <ActivityIndicator />
      </Center>
    );
  if (capture === null)
    return (
      <Center>
        <Sub>찾을 수 없어요.</Sub>
      </Center>
    );

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.screen}
    >
      <Source capture={capture} />
      {state === 'analyzing' && (
        <Card>
          <ActivityIndicator />
          <Sub style={{ textAlign: 'center' }}>분석 중이에요</Sub>
        </Card>
      )}
      {(state === 'failed' || state === 'stuck') && (
        <Failed
          capture={capture}
          stuck={state === 'stuck'}
          onRetried={() => close(false)}
          onSaved={() => close(false)}
        />
      )}
      {state === 'pending' && <Picker capture={capture} onDone={() => close(false)} />}
      {(state === 'duplicate' || state === 'auto_saved' || state === 'done') && (
        <AlreadySaved capture={capture} duplicate={capture.status === 'duplicate'} onOk={() => close(true)} />
      )}
    </ScrollView>
  );
}

function Source({ capture }: { capture: Capture }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    if (capture.image_path) imageUrl(capture.image_path).then(setUri);
  }, [capture.image_path]);
  return (
    <Card>
      {capture.image_path ? (
        uri ? (
          <Image source={{ uri }} style={styles.image} contentFit="contain" />
        ) : (
          <ActivityIndicator />
        )
      ) : (
        <Body>{capture.raw_text}</Body>
      )}
      {capture.source_app && <Small>{capture.source_app}</Small>}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// 5-2 · 5-3 · 5-4
// ---------------------------------------------------------------------------
function Picker({ capture, onDone }: { capture: Capture; onDone: () => void }) {
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    capture.candidates.filter((c) => c.state === 'pending').map(toDraft),
  );
  const [showEasy, setShowEasy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [result, setResult] = useState<ConfirmItem[] | null>(null);

  const patch = (key: string, f: (d: Draft) => Draft) => setDrafts((ds) => ds.map((d) => (d.key === key ? f(d) : d)));
  const main = drafts.filter((d) => !d.isEasy);
  const easy = drafts.filter((d) => d.isEasy);
  const selections = drafts
    .filter((d) => d.checked)
    .map(toSelection)
    .filter((s) => s.expression && s.senses.length);

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      setResult(await confirm(capture.id, selections));
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };

  if (result) return <SaveResult items={result} onOk={onDone} />;

  return (
    <View style={{ gap: 10 }}>
      <Heading>저장할 표현</Heading>
      {main.map((d) => (
        <DraftRow key={d.key} draft={d} onChange={(f) => patch(d.key, f)} />
      ))}
      {easy.length > 0 && (
        <Pressable onPress={() => setShowEasy((v) => !v)} hitSlop={8}>
          <Sub>{showEasy ? '쉬운 단어 접기' : `쉬운 단어 ${easy.length}개 펼치기`}</Sub>
        </Pressable>
      )}
      {showEasy && easy.map((d) => <DraftRow key={d.key} draft={d} onChange={(f) => patch(d.key, f)} />)}

      <ManualAdd
        sentence={capture.raw_text}
        onAdd={(expression, meaning) => setDrafts((ds) => [...ds, manualDraft(expression, meaning, capture.raw_text)])}
      />

      {saveError && <Small style={{ color: '#D70015' }}>{saveError}</Small>}
      <Button
        title={selections.length ? `저장 (${selections.length})` : '저장할 표현을 골라 주세요'}
        onPress={save}
        disabled={!selections.length}
        loading={saving}
      />
    </View>
  );
}

function manualDraft(expression: string, meaning: string, sentence: string | null): Draft {
  const key = `manual:${Date.now()}`;
  return {
    key,
    candidateId: null,
    checked: true,
    expanded: false,
    expression,
    originalExpression: expression,
    baseForm: null,
    cefr: null,
    article: null,
    isEasy: false,
    // 문장에 그 표현이 있을 때만 문맥으로 (빈칸 문제가 생김)
    contextSentence: sentence && sentence.toLowerCase().includes(expression.toLowerCase()) ? sentence : null,
    senses: [
      { key: `${key}:0`, meaning, original: meaning, index: null, matched: null, inContext: true, checked: true },
    ],
  };
}

function DraftRow({ draft: d, onChange }: { draft: Draft; onChange: (f: (d: Draft) => Draft) => void }) {
  const c = useColors();
  const matchedAll = d.senses.filter((s) => s.checked).every((s) => s.matched);
  return (
    <View style={{ gap: 6 }}>
      <Row
        onPress={() => onChange((x) => ({ ...x, expanded: !x.expanded }))}
        right={
          <Pressable
            hitSlop={12}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: d.checked }}
            onPress={() => onChange((x) => ({ ...x, checked: !x.checked }))}
          >
            <Check checked={d.checked} />
          </Pressable>
        }
      >
        <View style={styles.exprLine}>
          <Body style={{ fontWeight: '600' }}>
            {d.article ? `${d.article} ` : ''}
            {d.expression}
          </Body>
          {d.cefr && <Small>{d.cefr}</Small>}
          <Small style={{ fontSize: 20, fontWeight: '700' }}>{d.expanded ? '⌄' : '›'}</Small>
        </View>
        <Sub numberOfLines={d.expanded ? undefined : 1}>
          {d.senses.find((s) => s.inContext)?.meaning ?? d.senses[0]?.meaning}
          {matchedAll && d.senses.some((s) => s.checked) ? ' · 저장된 뜻' : ''}
        </Sub>
      </Row>

      {d.expanded && (
        <Card style={{ marginLeft: 12 }}>
          <Small>표현</Small>
          <TextInput
            value={d.expression}
            onChangeText={(t) => onChange((x) => ({ ...x, expression: t }))}
            style={[styles.input, { color: c.text, borderColor: c.border }]}
            autoCapitalize="none"
          />
          {d.baseForm && d.baseForm !== d.expression && <Small>기본형 {d.baseForm}</Small>}
          {d.contextSentence && <Small>“{d.contextSentence}”</Small>}
          <Small style={{ marginTop: 6 }}>뜻</Small>
          {d.senses.map((s) => (
            <View key={s.key} style={styles.senseRow}>
              <TextInput
                value={s.meaning}
                onChangeText={(t) =>
                  onChange((x) => ({ ...x, senses: x.senses.map((y) => (y.key === s.key ? { ...y, meaning: t } : y)) }))
                }
                // 원문에서 쓰인 뜻은 검정으로 강조 (2차 피드백 5-3)
                style={[
                  styles.input,
                  { flex: 1, borderColor: c.border, color: s.inContext ? c.text : c.sub },
                  s.inContext && { fontWeight: '600' },
                ]}
              />
              {s.matched && <Small>저장됨</Small>}
              <Pressable
                hitSlop={10}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: s.checked }}
                onPress={() =>
                  onChange((x) => ({
                    ...x,
                    checked: true,
                    senses: x.senses.map((y) => (y.key === s.key ? { ...y, checked: !y.checked } : y)),
                  }))
                }
              >
                <Check checked={s.checked} />
              </Pressable>
            </View>
          ))}
          <Pressable
            onPress={() =>
              onChange((x) => ({
                ...x,
                senses: [
                  ...x.senses,
                  {
                    key: `${x.key}:new${x.senses.length}`,
                    meaning: '',
                    original: '',
                    index: null,
                    matched: null,
                    inContext: false,
                    checked: true,
                  },
                ],
              }))
            }
          >
            <Small style={{ color: c.accent }}>+ 뜻 추가</Small>
          </Pressable>
        </Card>
      )}
    </View>
  );
}

function ManualAdd({ sentence, onAdd }: { sentence: string | null; onAdd: (expr: string, meaning: string) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [expr, setExpr] = useState('');
  const [meaning, setMeaning] = useState('');
  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} hitSlop={8}>
        <Body style={{ color: c.accent }}>+ 직접 입력</Body>
      </Pressable>
    );
  }
  return (
    <Card>
      <Small>원하는 표현이 없으면 직접 적어 주세요{sentence ? ' (원문 문장이 문맥으로 저장돼요)' : ''}</Small>
      <TextInput
        placeholder="표현"
        placeholderTextColor={c.sub}
        value={expr}
        onChangeText={setExpr}
        autoCapitalize="none"
        style={[styles.input, { color: c.text, borderColor: c.border }]}
      />
      <TextInput
        placeholder="뜻"
        placeholderTextColor={c.sub}
        value={meaning}
        onChangeText={setMeaning}
        style={[styles.input, { color: c.text, borderColor: c.border }]}
      />
      <View style={styles.twoButtons}>
        <Button title="취소" kind="secondary" style={{ flex: 1 }} onPress={() => setOpen(false)} />
        <Button
          title="추가"
          style={{ flex: 1 }}
          disabled={!expr.trim() || !meaning.trim()}
          onPress={() => {
            onAdd(expr.trim(), meaning.trim());
            setExpr('');
            setMeaning('');
            setOpen(false);
          }}
        />
      </View>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// 저장 결과 · F7 7-2 (7-4 분기 없이 하나로)
// ---------------------------------------------------------------------------
function SaveResult({ items, onOk }: { items: ConfirmItem[]; onOk: () => void }) {
  return (
    <View style={{ gap: 10 }}>
      {items.map((it) => (
        <OutcomeCard key={`${it.expression_id}:${it.outcome}`} item={it} />
      ))}
      <Button title="확인" onPress={onOk} />
    </View>
  );
}

function OutcomeCard({ item }: { item: ConfirmItem }) {
  const c = useColors();
  const title =
    item.outcome === 'resaved'
      ? '이미 저장된 표현이에요.'
      : item.outcome === 'new_sense'
        ? '새 뜻이 추가됐어요'
        : '저장했어요';
  return (
    <Card>
      <Small style={{ color: item.outcome === 'new' ? c.success : c.text, fontWeight: '600' }}>{title}</Small>
      <Body style={{ fontWeight: '600' }}>{item.expression}</Body>
      <Sub>{item.senses.map((s) => s.meaning).join(' · ')}</Sub>
      {item.outcome !== 'new' && <PastContexts expressionId={item.expression_id} />}
    </Card>
  );
}

function PastContexts({ expressionId }: { expressionId: string }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof fetchContexts>> | null>(null);
  useEffect(() => {
    if (open && !rows)
      fetchContexts(expressionId)
        .then(setRows)
        .catch(() => setRows([]));
  }, [open, rows, expressionId]);
  return (
    <View style={{ gap: 4 }}>
      <Pressable onPress={() => setOpen((v) => !v)} hitSlop={8}>
        <Small style={{ color: c.accent }}>{open ? '지난 문맥 접기' : '지난 문맥 보기'}</Small>
      </Pressable>
      {open && !rows && <ActivityIndicator />}
      {open &&
        rows?.map((r) => (
          <Small key={r.id}>
            “{r.sentence ?? '(문맥 없음)'}” · {new Date(r.saved_at).toLocaleDateString('ko-KR')}
          </Small>
        ))}
    </View>
  );
}

/** 중복(서버가 이미 재저장)·자동 저장 — '확인'으로 끝 */
function AlreadySaved({ capture, duplicate, onOk }: { capture: Capture; duplicate: boolean; onOk: () => void }) {
  const saved = capture.candidates.filter((x) => x.state === 'saved');
  const [items, setItems] = useState<ConfirmItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const out: ConfirmItem[] = [];
      for (const cand of saved) {
        const s = cand.senses.find((x) => x.in_context) ?? cand.senses[0];
        const exprId = s?.matched_sense_id ? await expressionIdOfSense(s.matched_sense_id) : null;
        out.push({
          expression_id: exprId ?? cand.id,
          expression: cand.base_form ?? cand.expression,
          outcome: duplicate && exprId ? 'resaved' : 'new',
          senses: s ? [{ sense_id: s.matched_sense_id ?? '', meaning: s.meaning, outcome: 'new' }] : [],
        });
      }
      if (alive) setItems(out);
    })();
    return () => {
      alive = false;
    };
    // capture가 바뀔 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capture.id]);

  const header = useMemo(() => (duplicate ? null : <Heading>자동 저장했어요</Heading>), [duplicate]);
  if (!items) return <ActivityIndicator />;
  return (
    <View style={{ gap: 10 }}>
      {header}
      {items.map((it) => (
        <OutcomeCard key={it.expression_id} item={it} />
      ))}
      <Button title="확인" onPress={onOk} />
    </View>
  );
}

function Failed({
  capture,
  stuck,
  onRetried,
  onSaved,
}: {
  capture: Capture;
  stuck: boolean;
  onRetried: () => void;
  onSaved: () => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const [manual, setManual] = useState<Draft[]>([]);
  const [result, setResult] = useState<ConfirmItem[] | null>(null);
  const [saving, setSaving] = useState(false);

  if (result) return <SaveResult items={result} onOk={onSaved} />;
  return (
    <View style={{ gap: 10 }}>
      <Card>
        <Body>{stuck ? '분석이 오래 걸리고 있어요.' : errorText(capture.error)}</Body>
        <Button
          title="다시 시도"
          loading={retrying}
          onPress={async () => {
            setRetrying(true);
            await retryAnalysis(capture.id);
            setRetrying(false);
            onRetried();
          }}
        />
      </Card>
      {manual.map((d) => (
        <Row key={d.key} right={<Check checked />}>
          <Body style={{ fontWeight: '600' }}>{d.expression}</Body>
          <Sub>{d.senses[0].meaning}</Sub>
        </Row>
      ))}
      <ManualAdd
        sentence={capture.raw_text}
        onAdd={(e, m) => setManual((ds) => [...ds, manualDraft(e, m, capture.raw_text)])}
      />
      {manual.length > 0 && (
        <Button
          title={`저장 (${manual.length})`}
          loading={saving}
          onPress={async () => {
            setSaving(true);
            try {
              setResult(await confirm(capture.id, manual.map(toSelection)));
            } finally {
              setSaving(false);
            }
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 14 },
  image: { width: '100%', height: 260, borderRadius: 8 },
  exprLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  senseRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 16,
  },
  twoButtons: { flexDirection: 'row', gap: 10 },
});
