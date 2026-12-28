// 검토 상세에서 고를 게 없는 경우
//   AlreadySaved: 중복이라 서버가 이미 저장함, 또는 검토가 끝난 글 — 결과만 보여 주고 '확인'
//   Failed: 분석 실패·멈춤 — 다시 시도(해도 소용없으면 뺀다), 또는 표현 직접 입력해 저장
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AddRow, Button, Card, ErrorText, IconButton, Loading, Page, SectionLabel, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { errorMessage } from '@/lib/errors';
import { useInbox } from '@/lib/inbox';
import { type Candidate, type ConfirmItem, errorText, limitedToday, retryAnalysis, retryUseless, savedSense } from '@/lib/review';
import { sentenceWith } from '@/lib/text-match';
import { useReconnected } from '@/lib/use-connection';
import { useNow } from '@/lib/use-now';

import { DuplicateDialog } from './DuplicateDialog';
import { ManualSheet } from './ManualSheet';
import { SavedRows } from './SavedRows';
import { SourceCard } from './SourceCard';
import { type Draft, type OutcomeProps, draftLine, toSelection, useConfirmSave, useDirty } from './model';

/** 중복으로 다시 저장된 후보. 안내창에서 지난 문맥을 보려고 기존 표현의 id까지 찾는다 */
async function fetchResaved(saved: Candidate[]): Promise<ConfirmItem[]> {
  const found = await Promise.all(
    saved.map(async (x): Promise<ConfirmItem | null> => {
      const id = (x.senses.find((s) => s.in_context) ?? x.senses[0])?.matched_sense_id;
      const old = id ? await savedSense(id) : null;
      if (!id || !old) return null;
      return {
        expression_id: old.expression_id,
        expression: x.base_form ?? x.expression,
        outcome: 'resaved',
        // 이번에 분석한 뜻이 아니라 저장해 둔 뜻
        senses: [{ sense_id: id, meaning: old.meaning, outcome: 'resaved' }],
      };
    }),
  );
  return found.filter((x) => x !== null);
}

/** 이미 저장한 것(중복 · 검토가 끝난 글) — 결과만 보여주고 '확인' */
export function AlreadySaved({ capture, top, onClose, leaving }: Omit<OutcomeProps, 'onDirty'>) {
  const saved = capture.candidates.filter((x) => x.state === 'saved');
  const duplicate = capture.status === 'duplicate';
  const [resaved, setResaved] = useState<ConfirmItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchResaved(capture.candidates.filter((x) => x.state === 'saved')).then(
        (r) => {
          setResaved(r);
          setError(null);
        },
        (e) => setError(errorMessage(e)),
      ),
    [capture],
  );
  useEffect(() => {
    if (duplicate) load();
  }, [duplicate, load]);
  useReconnected(() => {
    if (duplicate && !resaved) load();
  });

  if (duplicate && !resaved && error)
    return (
      <Page top={top()}>
        <SourceCard capture={capture} />
        <ErrorText>{error}</ErrorText>
        <Button
          title={t.common.retry}
          kind="secondary"
          onPress={() => {
            setError(null);
            load();
          }}
        />
      </Page>
    );
  if (duplicate && !resaved) return <Loading top={top()} />;
  if (duplicate && resaved?.length)
    return (
      <Page top={top()}>
        <SourceCard capture={capture} />
        <DuplicateDialog busy={!!leaving} items={resaved} captureId={capture.id} onOk={() => onClose({ reviewed: true })} onBack={() => onClose()} />
      </Page>
    );
  return (
    <Page top={top()} locked={!!leaving} footer={<Button title={t.common.confirm} loading={leaving === 'close'} disabled={leaving === 'delete'} onPress={() => onClose({ reviewed: true })} />}>
      <SourceCard capture={capture} />
      {saved.length ? (
        <View>
          <SectionLabel>{t.capture.autoSaved.title}</SectionLabel>
          <SavedRows candidates={saved} />
        </View>
      ) : (
        <T v="sub">{t.capture.autoSaved.removed}</T>
      )}
    </Page>
  );
}

export function Failed({
  capture,
  top,
  stuck,
  onClose,
  leaving,
  onDirty,
  onRetryFailed,
}: OutcomeProps & {
  stuck: boolean;
  /** 다시 분석하는 요청이 실패했을 때 */
  onRetryFailed: () => void;
}) {
  const c = useColors();
  const now = useNow();
  const { refresh: refreshInbox } = useInbox();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [manual, setManual] = useState<Draft[]>([]);
  const [sheet, setSheet] = useState(false);
  const { save, saving, saveError, result } = useConfirmSave(capture.id, onClose);
  useDirty(!saving && manual.length > 0, onDirty);
  const sentenceOf = (expr: string) => sentenceWith(expr, [], capture.raw_text);
  const canRetry = stuck || !retryUseless(capture, now);
  const f = t.capture.failed;

  return (
    <>
      <Page
        top={top(saving || retrying)}
        locked={saving || retrying || !!leaving}
        footer={
          manual.length ? (
            <>
              {saveError && <ErrorText>{saveError}</ErrorText>}
              <Button
                title={t.capture.saveSelected(manual.length)}
                loading={saving || leaving === 'close'}
                disabled={leaving === 'delete'}
                onPress={() => save(manual.map(toSelection))}
              />
            </>
          ) : canRetry ? (
            <>
              {retryError && <ErrorText>{retryError}</ErrorText>}
              <Button
                title={t.common.retry}
                loading={retrying || leaving === 'close'}
                disabled={leaving === 'delete'}
                onPress={async () => {
                  setRetrying(true);
                  setRetryError(null);
                  const err = await retryAnalysis(capture.id);
                  if (!err) await refreshInbox(); // 새 상태를 받기 전에 닫으면 목록에 '실패'가 남아 있다
                  setRetrying(false);
                  if (err) {
                    setRetryError(err);
                    onRetryFailed();
                  } else onClose();
                }}
              />
            </>
          ) : undefined
        }
      >
        <SourceCard capture={capture} highlight={manual.map((d) => ({ expression: d.expression, within: d.contextSentence }))} />
        {/* 실패는 빨간 테두리와 빨간 글씨로 */}
        <Card style={stuck ? undefined : { borderColor: c.error }}>
          <T v="item" style={stuck ? undefined : { color: c.error }}>
            {stuck ? f.stuck : errorText(capture, now)}
          </T>
          {/* 직접 입력한 것이 있으면 버튼이 '저장'으로 바뀌어 '다시 시도'가 없다 */}
          {!manual.length && (
            <T v="sub">
              {/* 한도를 다 쓴 날은 영역을 다시 지정해도 분석할 수 없다 */}
              {capture.image_path && !limitedToday(capture, now) ? (canRetry ? f.hintImage : f.hintImageNoRetry) : canRetry ? f.hint : f.hintNoRetry}
            </T>
          )}
        </Card>
        {manual.map((d) => (
          <View key={d.key} style={styles.candidate}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="item">{d.baseForm ?? d.expression}</T>
              <T v="caption">{draftLine(d, d.senses[0])}</T>
            </View>
            <IconButton
              flush
              name="close"
              label={f.remove(d.baseForm ?? d.expression)}
              onPress={() => setManual((ms) => ms.filter((m) => m.key !== d.key))}
            />
          </View>
        ))}
        <AddRow label={f.addManual} onPress={() => setSheet(true)} />
      </Page>
      <ManualSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        drafts={manual}
        noCandidates
        sentenceOf={sentenceOf}
        source={capture.raw_text}
        lang={capture.lang}
        onPick={() => setSheet(false)}
        onAdd={(draft) => {
          setManual((ds) => [...ds, draft]);
          setSheet(false);
        }}
      />
      {result && <DuplicateDialog items={result} captureId={capture.id} onOk={() => onClose({ saved: result.length })} />}
    </>
  );
}

const styles = StyleSheet.create({
  candidate: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
});
