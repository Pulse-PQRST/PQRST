// 검토 상세에서 고를 게 없는 경우
//   AlreadySaved: 서버가 이미 저장함(자동 저장·중복) — 결과만 보여 주고 '확인'
//   Failed: 분석 실패·멈춤 — 다시 시도, 또는 표현 직접 입력해 저장
import { type ReactNode, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AddRow, Button, Card, Checkbox, ErrorText, IconButton, Loading, Page, SectionLabel, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { type Capture, type ConfirmItem, errorText, expressionIdOfSense, retryAnalysis } from '@/lib/review';
import { sentenceWith } from '@/lib/sentences';

import { DuplicateDialog } from './DuplicateDialog';
import { ManualSheet } from './ManualSheet';
import { SourceCard } from './SourceCard';
import { type Draft, toSelection, manualDraft, type CloseFn, useConfirmSave } from './model';

/** 서버가 이미 저장한 것(자동 저장 켬 · 중복) — 결과만 보여주고 '확인' */
export function AlreadySaved({ capture, top, onClose }: { capture: Capture; top: ReactNode; onClose: CloseFn }) {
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
        <DuplicateDialog items={items} onOk={() => onClose({ reviewed: true })} onBack={() => onClose()} />
      </Page>
    );
  return (
    <Page top={top} footer={<Button title={t.common.confirm} onPress={() => onClose({ reviewed: true })} />}>
      <SourceCard capture={capture} />
      <SectionLabel>{t.capture.autoSaved.title}</SectionLabel>
      <View>
        {items.map((it) => (
          <View key={it.expression_id} style={styles.candidate}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="item">{it.expression}</T>
              <T v="caption">{it.senses.map((s) => s.meaning).join(' · ') || t.common.saved}</T>
            </View>
            <T v="meta">✓</T>
          </View>
        ))}
      </View>
    </Page>
  );
}

export function Failed({
  capture,
  top,
  stuck,
  onClose,
  onRetried,
}: {
  capture: Capture;
  top: ReactNode;
  stuck: boolean;
  onClose: CloseFn;
  onRetried: () => void;
}) {
  const c = useColors();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [manual, setManual] = useState<Draft[]>([]);
  const [sheet, setSheet] = useState(false);
  const { save, saving, saveError, result } = useConfirmSave(capture.id, onClose);
  const sentenceOf = (expr: string) => sentenceWith(expr, [], capture.raw_text);

  return (
    <>
      <Page
        top={top}
        footer={
          manual.length ? (
            <>
              {saveError && <ErrorText>{saveError}</ErrorText>}
              <Button title={t.capture.saveSelected(manual.length)} loading={saving} onPress={() => save(manual.map(toSelection))} />
            </>
          ) : (
            <>
              {retryError && <ErrorText>{retryError}</ErrorText>}
              <Button
                title={t.common.retry}
                loading={retrying}
                onPress={async () => {
                  setRetrying(true);
                  setRetryError(null);
                  const err = await retryAnalysis(capture.id);
                  setRetrying(false);
                  if (err) setRetryError(err);
                  else onRetried();
                }}
              />
            </>
          )
        }
      >
        <SourceCard capture={capture} />
        {/* 실패는 빨간 테두리와 빨간 글씨로 */}
        <Card style={stuck ? undefined : { borderColor: c.error }}>
          <T v="item" style={stuck ? undefined : { color: c.error }}>
            {stuck ? t.capture.failed.stuck : errorText(capture.error)}
          </T>
          <T v="sub">
            {capture.image_path
              ? t.capture.failed.hintImage
              : t.capture.failed.hint}
          </T>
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
              label={t.capture.failed.remove}
              onPress={() => setManual((ms) => ms.filter((m) => m.key !== d.key))}
            />
          </View>
        ))}
        <AddRow label={t.capture.failed.addManual} onPress={() => setSheet(true)} />
      </Page>
      <ManualSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        hidden={[]}
        sentenceOf={sentenceOf}
        source={capture.raw_text}
        lang={capture.lang}
        onReveal={() => {}}
        onAdd={(e, m, details, baseForm) => {
          setManual((ds) => [...ds, manualDraft(e, m, sentenceOf(e), details, baseForm)]);
          setSheet(false);
        }}
      />
      {result && <DuplicateDialog items={result} onOk={() => onClose({ saved: result.length })} />}
    </>
  );
}

const styles = StyleSheet.create({
  candidate: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
});
