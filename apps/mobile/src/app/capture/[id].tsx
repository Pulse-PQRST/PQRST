// F5 5-2 표현 고르기 · 5-3 뜻 펼치기 · 5-4 직접 입력 시트 · F7 7-2/7-3 저장 후 중복 안내
//   원문 카드(회색) → '후보 표현 · 난이도순' + '쉬운 단어 가리기' → 후보 행(왼쪽 체크, 오른쪽 CEFR)
//   다의어는 행을 누르면 아래로 펼침, 추천 뜻(문맥 뜻) 기본 체크 · 후보 행 sub-text는 항상 한 줄 (plan.md §12-B #22)
//   저장 → /confirm → 이미 있던 표현이면 7-2 팝업('이미 저장된 표현이에요.' / '새 뜻이 추가됐어요'), 아니면 목록 + 토스트
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import {
  AddRow,
  Button,
  Card,
  Center,
  Checkbox,
  Dialog,
  ErrorText,
  Icon,
  IconButton,
  Input,
  Loading,
  Page,
  SectionLabel,
  Sheet,
  T,
  TopBar,
  useColors,
} from '@/components/ui';
import { useInbox } from '@/lib/inbox';
import { shortDate, sourceLabel } from '@/lib/library';
import { usePrefs } from '@/lib/prefs';
import {
  type Candidate,
  type Capture,
  type ConfirmItem,
  confirm,
  dismiss,
  errorText,
  expressionIdOfSense,
  fetchCapture,
  fetchContexts,
  imageUrl,
  inboxState,
  markReviewed,
  relativeTime,
  retryAnalysis,
  type Selection,
  type SenseDetails,
} from '@/lib/review';
import { errorMessage } from '@/lib/errors';
import { genderLabel, type Grammar } from '@/lib/lang';

interface SenseDraft {
  key: string;
  meaning: string;
  index: number | null;
  matched: string | null;
  inContext: boolean;
  checked: boolean;
  // 뜻 단위 정보 (extract_v2) — 직접 입력은 /define 결과
  cefr: string | null;
  grammar: Grammar | null;
  reading: string | null;
  tip: string | null;
  details?: SenseDetails | null;
}

interface Draft {
  key: string;
  candidateId: string | null;
  checked: boolean;
  expanded: boolean;
  expression: string;
  baseForm: string | null;
  pos: string | null;
  isEasy: boolean;
  contextSentence: string | null;
  senses: SenseDraft[];
}

const POS_KO: Record<string, string> = {
  noun: '명사',
  verb: '동사',
  adjective: '형용사',
  adverb: '부사',
  phrase: '구',
  idiom: '숙어',
  preposition: '전치사',
  conjunction: '접속사',
  pronoun: '대명사',
};

function toDraft(c: Candidate): Draft {
  return {
    key: c.id,
    candidateId: c.id,
    checked: c.recommended,
    expanded: false,
    expression: c.expression,
    baseForm: c.base_form,
    pos: c.pos,
    isEasy: c.is_easy,
    contextSentence: c.context_sentence,
    senses: c.senses.map((s, i) => ({
      key: `${c.id}:${i}`,
      meaning: s.meaning,
      index: i,
      matched: s.matched_sense_id,
      inContext: s.in_context,
      // 추천 뜻(문맥 뜻)만 기본 체크. 문맥 뜻이 없으면 첫 뜻
      checked: c.senses.some((x) => x.in_context) ? s.in_context : i === 0,
      cefr: s.cefr ?? null,
      grammar: s.grammar ?? null,
      reading: s.reading ?? null,
      tip: s.tip ?? null,
    })),
  };
}

function toSelection(d: Draft): Selection {
  return {
    candidate_id: d.candidateId,
    expression: d.expression,
    base_form: d.baseForm,
    context_sentence: d.contextSentence,
    edited: false,
    senses: d.senses
      .filter((s) => s.checked)
      .map((s) => ({ meaning: s.meaning, index: s.index, matched_sense_id: s.matched, details: s.details ?? null })),
  };
}

function manualDraft(
  expression: string,
  meaning: string,
  sentence: string | null,
  details: SenseDetails | null = null,
): Draft {
  const key = `manual:${Date.now()}`;
  return {
    key,
    candidateId: null,
    checked: true,
    expanded: false,
    expression,
    baseForm: null,
    pos: details?.pos ?? null,
    isEasy: false,
    // 원문에 그 표현이 있을 때만 문맥으로 (빈칸 문제가 생김)
    contextSentence: sentence && sentence.toLowerCase().includes(expression.toLowerCase()) ? sentence : null,
    senses: [
      {
        key: `${key}:0`,
        meaning,
        index: null,
        matched: null,
        inContext: true,
        checked: true,
        cefr: details?.cefr ?? null,
        grammar: details?.grammar ?? null,
        reading: details?.reading ?? null,
        tip: details?.tip ?? null,
        details,
      },
    ],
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
        .catch((e) => setError(errorMessage(e))),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  const state = capture ? inboxState(capture) : null;
  useEffect(() => {
    if (state !== 'analyzing') return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [state, load]);

  /** 목록으로 — saved가 있으면 5-5 토스트 */
  const close = async (opts: { reviewed?: boolean; saved?: number } = {}) => {
    if (opts.reviewed && capture) await markReviewed(capture.id).catch(() => {});
    refreshInbox();
    if (opts.saved) router.dismissTo({ pathname: '/review', params: { saved: String(opts.saved) } });
    else router.back();
  };

  const remove = async () => {
    if (capture) await dismiss(capture.id).catch(() => {});
    close();
  };

  const top = <TopBar title="표현 고르기" onBack={() => router.back()} right={{ label: '삭제', onPress: remove }} />;

  if (error)
    return (
      <Page top={top}>
        <ErrorText>{error}</ErrorText>
      </Page>
    );
  if (capture === undefined) return <Loading />;
  if (capture === null)
    return (
      <Page top={top}>
        <Center>
          <T v="sub">찾을 수 없어요.</T>
        </Center>
      </Page>
    );

  if (state === 'pending') return <Picker capture={capture} top={top} onClose={close} />;
  if (state === 'failed' || state === 'stuck')
    return <Failed capture={capture} top={top} stuck={state === 'stuck'} onClose={close} onRetried={() => close()} />;
  if (state === 'analyzing')
    return (
      <Page top={top}>
        <SourceCard capture={capture} />
        <Card tone="fill" style={{ alignItems: 'center', paddingVertical: 24 }}>
          <ActivityIndicator />
          <T v="sub">분석 중이에요 · 보통 12초쯤 걸려요</T>
        </Card>
      </Page>
    );
  return <AlreadySaved capture={capture} top={top} onClose={close} />;
}

/** 원문 카드 (회색) + 문장 번역 + '출처 · 시간' */
function SourceCard({ capture }: { capture: Capture }) {
  const c = useColors();
  const [uri, setUri] = useState<string | null>(null);
  // 문장 번역 (extract_v2 contexts[].translation) — 후보마다 붙어 오니 겹치지 않게 순서대로
  const translations = [
    ...new Set(capture.candidates.map((x) => x.context_translation).filter((t): t is string => !!t)),
  ];
  useEffect(() => {
    if (capture.image_path) imageUrl(capture.image_path).then(setUri);
  }, [capture.image_path]);
  const source = capture.source_app && capture.source !== 'share_text' ? capture.source_app : sourceLabel(capture.source);
  return (
    <View style={{ gap: 8 }}>
      <Card tone="fill">
        {capture.image_path ? (
          uri ? (
            <Image source={{ uri }} style={styles.image} contentFit="contain" />
          ) : (
            <ActivityIndicator />
          )
        ) : (
          <T v="body">{capture.raw_text}</T>
        )}
        {translations.length > 0 && (
          <T v="sub" style={{ color: c.sub }}>
            {translations.join(' ')}
          </T>
        )}
      </Card>
      <T v="tiny">
        {source} · {relativeTime(capture.created_at)}
      </T>
    </View>
  );
}

// ---------------------------------------------------------------------------
// 5-2 · 5-3 · 5-4
// ---------------------------------------------------------------------------
function Picker({
  capture,
  top,
  onClose,
}: {
  capture: Capture;
  top: ReactNode;
  onClose: (o?: { reviewed?: boolean; saved?: number }) => void;
}) {
  const c = useColors();
  const { prefs, setPrefs } = usePrefs();
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    capture.candidates.filter((x) => x.state === 'pending').map(toDraft),
  );
  const [revealed, setRevealed] = useState<string[]>([]);
  const [manualOpen, setManualOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [result, setResult] = useState<ConfirmItem[] | null>(null);

  const patch = (key: string, f: (d: Draft) => Draft) => setDrafts((ds) => ds.map((d) => (d.key === key ? f(d) : d)));
  const visible = drafts.filter((d) => !(prefs.hideEasy && d.isEasy && !revealed.includes(d.key) && !d.checked));
  const selections = drafts
    .filter((d) => d.checked)
    .map(toSelection)
    .filter((s) => s.senses.length);

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const items = await confirm(capture.id, selections);
      if (items.some((i) => i.outcome !== 'new')) setResult(items);
      else onClose({ saved: items.length });
    } catch (e) {
      setSaveError(errorMessage(e, '저장하지 못했어요.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Page
        top={top}
        footer={
          <>
            {saveError && <ErrorText>{saveError}</ErrorText>}
            <Button
              title={selections.length ? `선택한 ${selections.length}개 저장` : '저장할 표현을 골라 주세요'}
              onPress={save}
              disabled={!selections.length}
              loading={saving}
            />
          </>
        }
        contentStyle={{ gap: 32 }}
      >
        <SourceCard capture={capture} />
        <View style={{ gap: 12 }}>
          <SectionLabel
            right={
              <Pressable
                onPress={() => setPrefs({ hideEasy: !prefs.hideEasy })}
                hitSlop={12}
                accessibilityRole="switch"
                accessibilityState={{ checked: prefs.hideEasy }}
              >
                <T v="meta" style={{ color: c.text }}>
                  쉬운 단어 가리기 {prefs.hideEasy ? '●' : '○'}
                </T>
              </Pressable>
            }
          >
            후보 표현 · 난이도순
          </SectionLabel>
          <View>
            {visible.map((d) => (
              <CandidateRow key={d.key} draft={d} onChange={(f) => patch(d.key, f)} />
            ))}
            {!visible.length && <T v="sub">쉬운 단어만 있어요. ‘쉬운 단어 가리기’를 꺼 보세요.</T>}
          </View>
          <AddRow label="+ 후보에 없으면 직접 입력" onPress={() => setManualOpen(true)} />
        </View>
      </Page>

      <ManualSheet
        visible={manualOpen}
        onClose={() => setManualOpen(false)}
        hidden={drafts.filter((d) => !visible.includes(d))}
        sentence={capture.raw_text}
        onReveal={(key) => {
          setRevealed((r) => [...r, key]);
          patch(key, (d) => ({ ...d, checked: true }));
          setManualOpen(false);
        }}
        onAdd={(expr, meaning) => {
          setDrafts((ds) => [...ds, manualDraft(expr, meaning, capture.raw_text)]);
          setManualOpen(false);
        }}
      />

      {result && <DuplicateDialog items={result} onOk={() => onClose({ saved: result.length })} />}
    </>
  );
}

function CandidateRow({ draft: d, onChange }: { draft: Draft; onChange: (f: (d: Draft) => Draft) => void }) {
  const multi = d.senses.length > 1;
  const main = d.senses.find((s) => s.inContext) ?? d.senses[0];
  const pos = d.pos ? (POS_KO[d.pos.toLowerCase()] ?? d.pos) : null;
  // 성은 뜻마다 다를 수 있어서(el capital / la capital) 문맥 뜻의 grammar.gender (v3)
  const g = genderLabel(main?.grammar, true);
  const gender = g ? `(${g})` : '';
  const subParts = [
    main?.reading ?? null,
    pos ? `${pos}${gender}` : null,
    main ? `${multi ? `${(main.index ?? 0) + 1}. ` : ''}${main.meaning}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const cefr = main?.cefr ?? null;
  const toggle = () => onChange((x) => ({ ...x, checked: !x.checked }));

  return (
    <View>
      <Pressable
        onPress={multi ? () => onChange((x) => ({ ...x, expanded: !x.expanded })) : toggle}
        accessibilityRole={multi ? 'button' : 'checkbox'}
        accessibilityState={multi ? { expanded: d.expanded } : { checked: d.checked }}
        style={styles.candidate}
      >
        <Pressable onPress={toggle} hitSlop={12} accessibilityRole="checkbox" accessibilityState={{ checked: d.checked }}>
          <Checkbox checked={d.checked} />
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="item">{d.expression}</T>
          {/* 펼침과 상관없이 한 줄: 앞은 '…'로 줄이고 '뜻 N개'는 잘리지 않게 고정 (#22) */}
          <View style={styles.subLine}>
            <T v="caption" numberOfLines={1} style={{ flex: 1 }}>
              {subParts}
            </T>
            {multi && (
              <T v="caption" style={{ flexShrink: 0 }}>
                뜻 {d.senses.length}개
              </T>
            )}
          </View>
        </View>
        {cefr && <T v="meta">{cefr}</T>}
        {multi && (
          <View style={styles.chevron}>
            <Icon name={d.expanded ? 'up' : 'down'} />
          </View>
        )}
      </Pressable>

      {d.expanded && (
        <Card tone="fill" style={{ gap: 0, paddingVertical: 8, marginBottom: 8 }}>
          {d.senses.map((s, i) => (
            <Pressable
              key={s.key}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: s.checked }}
              onPress={() =>
                onChange((x) => {
                  const senses = x.senses.map((y) => (y.key === s.key ? { ...y, checked: !y.checked } : y));
                  return { ...x, senses, checked: senses.some((y) => y.checked) };
                })
              }
              style={styles.senseRow}
            >
              <Checkbox checked={s.checked} />
              <View style={{ flex: 1, gap: 2 }}>
                <T v="text" style={{ fontWeight: '700' }}>
                  {i + 1}. {s.meaning}
                </T>
                {/* 다른 뜻은 상태 문구 없음 — 기본 체크는 체크 표시로 이미 보임 (#22). 팁·난이도는 뜻마다 (v3) */}
                {(s.matched || s.inContext || s.tip) && (
                  <T v="caption">
                    {[s.matched ? '이미 저장된 뜻' : s.inContext ? '이 문장에서 쓰인 뜻' : null, s.tip]
                      .filter(Boolean)
                      .join(' · ')}
                  </T>
                )}
              </View>
            </Pressable>
          ))}
        </Card>
      )}
    </View>
  );
}

/** 5-4 직접 입력 — 숨긴 표현에서 먼저 찾고, 없으면 뜻을 적어 후보에 추가 */
function ManualSheet({
  visible,
  onClose,
  hidden,
  sentence,
  onReveal,
  onAdd,
}: {
  visible: boolean;
  onClose: () => void;
  hidden: Draft[];
  sentence: string | null;
  onReveal: (key: string) => void;
  onAdd: (expr: string, meaning: string) => void;
}) {
  const [expr, setExpr] = useState('');
  const [meaning, setMeaning] = useState('');
  const [needMeaning, setNeedMeaning] = useState(false);

  const reset = () => {
    setExpr('');
    setMeaning('');
    setNeedMeaning(false);
  };

  const submit = () => {
    const q = expr.trim().toLowerCase();
    if (!q) return;
    const hit = hidden.find((d) => d.expression.toLowerCase() === q || (d.baseForm ?? '').toLowerCase() === q);
    if (hit) {
      onReveal(hit.key);
      return reset();
    }
    if (!needMeaning) return setNeedMeaning(true);
    if (!meaning.trim()) return;
    onAdd(expr.trim(), meaning.trim());
    reset();
  };

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        reset();
        onClose();
      }}
      title="직접 입력"
    >
      <Input
        value={expr}
        onChangeText={(t) => {
          setExpr(t);
          setNeedMeaning(false);
        }}
        placeholder="저장할 표현"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        returnKeyType="next"
        onSubmitEditing={submit}
      />
      {needMeaning && (
        <Input value={meaning} onChangeText={setMeaning} placeholder="뜻 (예: 역할)" autoFocus onSubmitEditing={submit} />
      )}
      <T v="caption">
        {needMeaning
          ? `후보에 없는 표현이에요. 뜻을 적어 주세요${sentence ? ' (원문이 문맥으로 저장돼요)' : ''}`
          : '후보에 없는 표현을 적어 주세요'}
      </T>
      <Button title="추가" disabled={!expr.trim() || (needMeaning && !meaning.trim())} onPress={submit} />
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// F7 7-2 · 7-3 — 저장 후 중복 안내 (새 뜻이면 제목만 '새 뜻이 추가됐어요')
// ---------------------------------------------------------------------------
function DuplicateDialog({ items, onOk }: { items: ConfirmItem[]; onOk: () => void }) {
  const c = useColors();
  const dup = items.filter((i) => i.outcome !== 'new');
  const resaved = dup.some((i) => i.outcome === 'resaved');
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof fetchContexts>> | null>(null);

  const firstId = dup[0]?.expression_id;
  useEffect(() => {
    if (open && firstId)
      fetchContexts(firstId)
        .then((r) => setRows(r.slice(1, 4))) // 방금 저장한 문맥은 빼고 지난 것만
        .catch(() => setRows([]));
  }, [open, firstId]);

  return (
    <Dialog visible>
      <T v="heading">{resaved ? '이미 저장된 표현이에요.' : '새 뜻이 추가됐어요'}</T>
      <View style={{ gap: 4 }}>
        {dup.map((i) => (
          <T key={i.expression_id} v="text" style={{ color: c.sub, fontWeight: '500' }}>
            {i.expression} · {i.senses.map((s, n) => `${i.senses.length > 1 ? `${n + 1}. ` : ''}${s.meaning}`).join(' · ')}
          </T>
        ))}
      </View>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.pastToggle}
      >
        <T v="sub" style={{ flex: 1, fontWeight: '500' }}>
          {open ? '지난 문맥 접기' : '지난 문맥 보기'}
        </T>
        <View style={styles.chevron}>
          <Icon name={open ? 'up' : 'down'} />
        </View>
      </Pressable>
      {open && !rows && <ActivityIndicator />}
      {open &&
        rows?.map((r) => (
          <Card key={r.id} tone="fill" style={{ padding: 12, gap: 2, borderRadius: 8 }}>
            <T v="tiny" style={{ fontWeight: '500' }}>
              {shortDate(r.saved_at)} · {r.source_app && r.source === 'llm_import' ? r.source_app : sourceLabel(r.source)}
            </T>
            <T v="sub" style={{ color: c.text }} numberOfLines={1}>
              {r.sentence ?? '(문맥 없음)'}
            </T>
          </Card>
        ))}
      {open && rows?.length === 0 && <T v="caption">지난 문맥이 없어요</T>}
      <Button title="확인" onPress={onOk} />
    </Dialog>
  );
}

/** 서버가 이미 저장한 것(자동 저장 켬 · 중복) — 결과만 보여주고 '확인' */
function AlreadySaved({
  capture,
  top,
  onClose,
}: {
  capture: Capture;
  top: ReactNode;
  onClose: (o?: { reviewed?: boolean; saved?: number }) => void;
}) {
  const [items, setItems] = useState<ConfirmItem[] | null>(null);
  const duplicate = capture.status === 'duplicate';

  useEffect(() => {
    let alive = true;
    (async () => {
      const out: ConfirmItem[] = [];
      for (const cand of capture.candidates.filter((x) => x.state === 'saved')) {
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
  }, [capture, duplicate]);

  if (!items) return <Loading />;
  if (items.some((i) => i.outcome !== 'new'))
    return (
      <Page top={top}>
        <SourceCard capture={capture} />
        <DuplicateDialog items={items} onOk={() => onClose({ reviewed: true })} />
      </Page>
    );
  return (
    <Page top={top} footer={<Button title="확인" onPress={() => onClose({ reviewed: true })} />}>
      <SourceCard capture={capture} />
      <SectionLabel>자동 저장한 표현</SectionLabel>
      <View>
        {items.map((it) => (
          <View key={it.expression_id} style={styles.candidate}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="item">{it.expression}</T>
              <T v="caption">{it.senses.map((s) => s.meaning).join(' · ') || '저장됨'}</T>
            </View>
            <T v="meta">✓</T>
          </View>
        ))}
      </View>
    </Page>
  );
}

function Failed({
  capture,
  top,
  stuck,
  onClose,
  onRetried,
}: {
  capture: Capture;
  top: ReactNode;
  stuck: boolean;
  onClose: (o?: { reviewed?: boolean; saved?: number }) => void;
  onRetried: () => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const [manual, setManual] = useState<Draft[]>([]);
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<ConfirmItem[] | null>(null);

  const save = async () => {
    setSaving(true);
    try {
      const items = await confirm(capture.id, manual.map(toSelection));
      if (items.some((i) => i.outcome !== 'new')) setResult(items);
      else onClose({ saved: items.length });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Page
        top={top}
        footer={
          manual.length ? (
            <Button title={`선택한 ${manual.length}개 저장`} loading={saving} onPress={save} />
          ) : (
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
          )
        }
      >
        <SourceCard capture={capture} />
        <Card>
          <T v="item">{stuck ? '분석이 오래 걸리고 있어요' : errorText(capture.error)}</T>
          <T v="sub">다시 시도하거나, 저장할 표현을 직접 입력할 수 있어요</T>
        </Card>
        {manual.map((d) => (
          <View key={d.key} style={styles.candidate}>
            <Checkbox checked />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="item">{d.expression}</T>
              <T v="caption">{d.senses[0].meaning}</T>
            </View>
            <IconButton
              name="close"
              label="빼기"
              onPress={() => setManual((ms) => ms.filter((m) => m.key !== d.key))}
            />
          </View>
        ))}
        <AddRow label="+ 직접 입력" onPress={() => setSheet(true)} />
      </Page>
      <ManualSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        hidden={[]}
        sentence={capture.raw_text}
        onReveal={() => {}}
        onAdd={(e, m) => {
          setManual((ds) => [...ds, manualDraft(e, m, capture.raw_text)]);
          setSheet(false);
        }}
      />
      {result && <DuplicateDialog items={result} onOk={() => onClose({ saved: result.length })} />}
    </>
  );
}

const styles = StyleSheet.create({
  subLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  image: { width: '100%', height: 240, borderRadius: 8 },
  candidate: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  chevron: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  senseRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  pastToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
});
