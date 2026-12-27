// 5-2 표현 고르기 · 5-3 뜻 펼치기 · 뜻 고치기 시트
//   후보 행(왼쪽 체크, 오른쪽 CEFR) · 다의어는 눌러서 펼침, 문맥 뜻만 기본 체크 · '쉬운 단어 가리기' · '+ 직접 입력'(ManualSheet)
//   자동 저장된 것이 있으면 위에 보여 주고, 남은 후보는 골라도 되고 [확인]만 눌러도 된다. 다 저장했어도 빠진 표현은 직접 입력할 수 있다
//   체크한 표현 아래에 제안한 태그 — 누르면 고치는 시트. 이미 저장한 표현인지는 검토에서 알려 주지 않는다 (잊었는지 스스로 판단하게)
import { useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { TagPicker } from '@/components/Tags';
import { AddRow, Button, Card, Checkbox, Chip, ErrorText, Icon, IconButton, Input, Page, SectionLabel, Sheet, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { a11yCheckbox, a11yState } from '@/lib/a11y';
import { logEvent } from '@/lib/events';
import { genderLabel } from '@/lib/grammar';
import { useSaveSetting } from '@/lib/prefs';
import { useProfile } from '@/lib/profile';
import { wasSaved } from '@/lib/review';
import { dots, sentenceWith, shownReading } from '@/lib/text-match';
import { tagLabel, tagRef } from '@/lib/tags';

import { mainSense, setChecked, startWith, toggleSense } from './check';
import { DuplicateDialog } from './DuplicateDialog';
import { ManualSheet } from './ManualSheet';
import { SavedRows } from './SavedRows';
import { SourceCard } from './SourceCard';
import { type Draft, POS_KO, type OutcomeProps, toDraft, toSelection, useConfirmSave, useDirty } from './model';

export function Picker({ capture, top, onClose, leaving, onDirty }: OutcomeProps) {
  const c = useColors();
  const hideEasy = useProfile().profile.hide_easy;
  const saveSetting = useSaveSetting();
  const saved = capture.candidates.filter((x) => x.state === 'saved');
  /** 자동 저장이 끝난 글. 저장된 것을 모두 지웠어도 더 고르지 않고 확인할 수 있다 */
  const settled = capture.candidates.some(wasSaved);
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    capture.candidates
      .filter((x) => x.state === 'pending')
      .map(toDraft)
      .map((d) => (settled ? { ...d, checked: false } : d)),
  );
  /** 고를 후보가 있었는지. 자동으로 다 저장했으면 직접 입력만 남는다 */
  const hasCandidates = capture.candidates.some((x) => x.state === 'pending');
  /** '쉬운 단어 가리기'를 저장하지 못한 이유 */
  const [hideError, setHideError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string[]>([]);
  const [manualOpen, setManualOpen] = useState(false);
  const { save, saving, saveError, result } = useConfirmSave(capture.id, onClose);
  /** 태그를 고치는 후보의 key */
  const [tagging, setTagging] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ draftKey: string; senseKey: string } | null>(null);

  const patch = (key: string, f: (d: Draft) => Draft) => setDrafts((ds) => ds.map((d) => (d.key === key ? f(d) : d)));
  const editingDraft = editing ? drafts.find((d) => d.key === editing.draftKey) : undefined;
  const editingSense = editingDraft?.senses.find((x) => x.key === editing?.senseKey);
  const sentenceOf = (expr: string) => sentenceWith(expr, drafts.map((d) => (d.candidateId ? d.contextSentence : null)), capture.raw_text);
  const visible = drafts.filter((d) => !(hideEasy && d.isEasy && !revealed.includes(d.key) && !d.checked));
  const selections = drafts
    .filter((d) => d.checked)
    .map(toSelection)
    .filter((s) => s.senses.length);
  // 체크만 바꾼 것은 다시 하기 쉬워서 묻지 않는다
  useDirty(!saving && selections.some((s) => !s.candidate_id || s.edited), onDirty);

  return (
    <>
      <Page
        top={top(saving)}
        locked={saving || leaving}
        footer={
          <>
            {(saveError ?? hideError) && <ErrorText>{saveError ?? hideError}</ErrorText>}
            {settled && !selections.length ? (
              <Button title={t.common.confirm} loading={leaving} onPress={() => onClose({ reviewed: true })} />
            ) : (
              <Button
                title={selections.length ? t.capture.saveSelected(selections.length) : t.capture.picker.pickPrompt}
                onPress={() => save(selections)}
                disabled={!selections.length}
                loading={saving || leaving}
              />
            )}
          </>
        }
        contentStyle={{ gap: 32 }}
      >
        {/* 형광은 저장된 것과 지금 체크한 표현을 따라간다 */}
        <SourceCard
          capture={capture}
          highlight={[
            ...saved.map((x) => ({ expression: x.expression, within: x.context_sentence })),
            ...drafts.filter((d) => d.checked).map((d) => ({ expression: d.expression, within: d.contextSentence })),
          ]}
        />
        {settled && !saved.length && <T v="sub">{t.capture.autoSaved.removed}</T>}
        {saved.length > 0 && (
          <View>
            <SectionLabel>{t.capture.autoSaved.title}</SectionLabel>
            <SavedRows candidates={saved} />
          </View>
        )}
        <View style={{ gap: 12 }}>
          <SectionLabel
            right={
              hasCandidates && (
                <Pressable
                  onPress={async () => setHideError(await saveSetting('hide_easy', !hideEasy))}
                  hitSlop={12}
                  accessibilityRole="switch"
                  accessibilityLabel={t.capture.picker.hideEasyLabel}
                  accessibilityState={{ checked: hideEasy }}
                >
                  <T v="meta" style={{ color: c.text }}>
                    {t.capture.picker.hideEasy(hideEasy)}
                  </T>
                </Pressable>
              )
            }
          >
            {settled ? t.capture.autoSaved.more : t.capture.picker.candidatesLabel}
          </SectionLabel>
          {(hasCandidates || visible.length > 0) && (
            <View>
              {visible.map((d) => (
                <CandidateRow
                  key={d.key}
                  draft={d}
                  onChange={(f) => {
                    // 가리기를 켰어도 손댄 줄은 남긴다. 체크를 푸는 순간 사라지면 다른 뜻을 고를 수 없다
                    if (hideEasy && d.isEasy) setRevealed((r) => (r.includes(d.key) ? r : [...r, d.key]));
                    patch(d.key, f);
                  }}
                  onEditTags={() => setTagging(d.key)}
                  onEditSense={(senseKey) => setEditing({ draftKey: d.key, senseKey })}
                />
              ))}
              {!visible.length && <T v="sub">{t.capture.picker.onlyEasy}</T>}
            </View>
          )}
          <AddRow label={hasCandidates ? t.capture.picker.addManual : t.capture.picker.addManualOnly} onPress={() => setManualOpen(true)} />
        </View>
      </Page>

      <ManualSheet
        visible={manualOpen}
        onClose={() => setManualOpen(false)}
        drafts={drafts}
        noCandidates={!hasCandidates}
        sentenceOf={sentenceOf}
        source={capture.raw_text}
        lang={capture.lang}
        onPick={(key) => {
          setRevealed((r) => [...r, key]);
          patch(key, (d) => setChecked(d, true));
          setManualOpen(false);
        }}
        onAdd={(draft) => {
          setDrafts((ds) => [...ds, draft]);
          setManualOpen(false);
        }}
      />

      <EditMeaningSheet
        meaning={editingSense?.meaning ?? null}
        onClose={() => setEditing(null)}
        onSave={(meaning) => {
          if (!editing || !editingSense) return;
          if (meaning !== editingSense.meaning) {
            patch(editing.draftKey, (d) => ({
              ...d,
              checked: true,
              senses: startWith(d, editing.senseKey).senses.map((x) =>
                x.key === editing.senseKey ? { ...x, meaning, edited: true, matched: null, tip: null, checked: true } : x,
              ),
            }));
            logEvent('sense_edited', { candidate_id: editingDraft?.candidateId ?? null, where: 'review' });
          }
          setEditing(null);
        }}
      />

      <TagPicker
        visible={tagging !== null}
        onClose={() => setTagging(null)}
        selected={drafts.find((d) => d.key === tagging)?.tags ?? []}
        onSave={(tags) => {
          if (tagging) patch(tagging, (d) => ({ ...d, tags }));
          setTagging(null);
        }}
      />

      {result && <DuplicateDialog items={result} captureId={capture.id} onOk={() => onClose({ saved: result.length })} />}
    </>
  );
}

function CandidateRow({
  draft: d,
  onChange,
  onEditTags,
  onEditSense,
}: {
  draft: Draft;
  onChange: (f: (d: Draft) => Draft) => void;
  onEditTags: () => void;
  onEditSense: (senseKey: string) => void;
}) {
  const multi = d.senses.length > 1;
  // 글씨가 크면 뜻과 '뜻 N개'가 한 줄에 안 들어가 품사만 남는다 → 뜻을 두 줄까지 보이고 개수는 아래로
  const large = useWindowDimensions().fontScale > 1.3;
  // 접어도 저장할 뜻을 알 수 있게, 켜진 후보는 고른 뜻 중에서 보인다
  const main = (d.checked && mainSense(d.senses.filter((s) => s.checked))) || mainSense(d.senses);
  // 저장하면 보이는 이름과 같게 기본형으로. 읽는 법도 기본형 기준이다
  const name = d.baseForm ?? d.expression;
  const pos = d.pos ? (POS_KO[d.pos.toLowerCase()] ?? d.pos) : null;
  // 성은 뜻마다 다를 수 있어서(el capital / la capital) 문맥 뜻의 grammar.gender
  const g = genderLabel(main?.grammar, true);
  const gender = g ? `(${g})` : '';
  const subParts = dots([
    shownReading(main?.reading, name),
    pos ? `${pos}${gender}` : null,
    main ? `${multi ? `${(main.index ?? 0) + 1}. ` : ''}${main.meaning}` : null,
  ]);
  const cefr = main?.cefr ?? null;
  const toggle = () => onChange((x) => setChecked(x, !x.checked));

  return (
    <View>
      <Pressable
        onPress={multi ? () => onChange((x) => ({ ...x, expanded: !x.expanded })) : toggle}
        {...(multi ? { accessibilityRole: 'button', ...a11yState({ checked: d.checked, expanded: d.expanded }) } : a11yCheckbox(d.checked))}
        // 줄 전체가 하나로 묶여 안의 버튼을 따로 누를 수 없다 (VoiceOver) → 동작으로 준다.
        //   이름을 안 주면 연필의 '뜻 고치기'까지 이어 읽어, 누르면 뜻을 고치는 줄처럼 들린다
        accessibilityLabel={spoken([name, subParts, multi ? t.capture.picker.senseCount(d.senses.length) : main?.tip, cefr])}
        accessibilityActions={multi ? [{ name: 'check', label: t.capture.picker.check }] : [{ name: 'edit', label: t.capture.editMeaning.title }]}
        onAccessibilityAction={() => (multi ? toggle() : main && onEditSense(main.key))}
        style={styles.candidate}
      >
        <Pressable onPress={toggle} hitSlop={12} {...a11yCheckbox(d.checked)}>
          <Checkbox checked={d.checked} />
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="item">{name}</T>
          {/* 뜻이 여럿이면 한 줄: 앞은 '…'로 줄이고 '뜻 N개'는 잘리지 않게 고정 (전체는 펼쳐서 봄).
              뜻이 하나면 펼칠 곳이 없으므로 뜻을 자르지 않고, 팁도 아래에 같이 보임 */}
          <View style={large ? undefined : styles.subLine}>
            <T v="caption" numberOfLines={multi ? (large ? 2 : 1) : undefined} style={large ? undefined : { flex: 1 }}>
              {subParts}
            </T>
            {multi && (
              <T v="caption" style={{ flexShrink: 0 }}>
                {t.capture.picker.senseCount(d.senses.length)}
              </T>
            )}
          </View>
          {!multi && main?.tip ? <T v="caption">{main.tip}</T> : null}
        </View>
        {cefr && <T v="meta" maxFontSizeMultiplier={1.5}>{cefr}</T>}
        {/* 뜻 글자만 고칠 수 있음 — 뜻이 하나면 행에서, 여럿이면 펼친 뜻마다 */}
        {!multi && main && <IconButton name="edit" label={t.capture.editMeaning.title} onPress={() => onEditSense(main.key)} />}
        {multi && (
          <View style={styles.chevron}>
            <Icon name={d.expanded ? 'up' : 'down'} />
          </View>
        )}
      </Pressable>

      {d.checked && (
        <View style={styles.tags}>
          {d.tags?.map((x) => (
            <Chip key={tagRef(x)} label={tagLabel(x)} onPress={onEditTags} />
          ))}
          <Chip tone="add" label={t.tags.add} accessibilityLabel={t.tags.editOf(name)} onPress={onEditTags} />
        </View>
      )}

      {d.expanded && (
        <Card tone="fill" style={{ gap: 0, paddingVertical: 8, marginBottom: 8 }}>
          {d.senses.map((s, i) => (
            <Pressable
              key={s.key}
              {...a11yCheckbox(d.checked && s.checked)}
              accessibilityLabel={spoken([`${i + 1}. ${s.meaning}`, s.inContext && t.capture.picker.senseInContext, s.tip])}
              accessibilityActions={[{ name: 'edit', label: t.capture.editMeaning.title }]}
              onAccessibilityAction={() => onEditSense(s.key)}
              onPress={() => onChange((x) => toggleSense(x, s.key))}
              style={styles.senseRow}
            >
              <Checkbox checked={d.checked && s.checked} />
              <View style={{ flex: 1, gap: 2 }}>
                <T v="text" style={{ fontWeight: '700' }}>
                  {i + 1}. {s.meaning}
                </T>
                {/* 다른 뜻은 상태 문구 없음 — 기본 체크는 체크 표시로 이미 보임 */}
                {(s.inContext || s.tip) && (
                  <T v="caption">
                    {dots([s.inContext ? t.capture.picker.senseInContext : null, s.tip])}
                  </T>
                )}
              </View>
              <IconButton name="edit" label={t.capture.editMeaning.nth(i + 1)} onPress={() => onEditSense(s.key)} />
            </Pressable>
          ))}
        </Card>
      )}
    </View>
  );
}

/** 화면 읽기 이름: 빈 것은 빼고 잇는다 */
const spoken = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(', ');

/** 검토에서 뜻 글자 고치기 — 표현 글자는 안 고침 */
function EditMeaningSheet({
  meaning,
  onClose,
  onSave,
}: {
  meaning: string | null;
  onClose: () => void;
  onSave: (meaning: string) => void;
}) {
  const [text, setText] = useState(meaning ?? '');
  const [shownFor, setShownFor] = useState(meaning);
  if (shownFor !== meaning) {
    setShownFor(meaning);
    setText(meaning ?? '');
  }
  return (
    <Sheet visible={meaning !== null} onClose={onClose} title={t.capture.editMeaning.title}>
      <Input value={text} onChangeText={setText} placeholder={t.capture.editMeaning.placeholder} autoFocus maxLength={200} onSubmitEditing={() => text.trim() && onSave(text.trim())} />
      <T v="caption">{t.capture.editMeaning.note}</T>
      <Button title={t.common.save} disabled={!text.trim()} onPress={() => onSave(text.trim())} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  candidate: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  chevron: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  senseRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 32, paddingBottom: 10 },
  subLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
