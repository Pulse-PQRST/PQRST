// 5-2 표현 고르기 · 5-3 뜻 펼치기 · 표현과 뜻 고치기(EditSheet)
//   후보 행(왼쪽 체크, 오른쪽 CEFR) · 다의어는 눌러서 펼침, 문맥 뜻만 기본 체크 · '쉬운 단어 가리기' · '+ 직접 입력'(ManualSheet)
//   자동 저장된 것이 있으면 위에 보여 주고, 남은 후보는 골라도 되고 [확인]만 눌러도 된다
//   체크한 표현 아래에 제안한 태그 — 누르면 고치는 시트. 이미 저장한 표현인지는 검토에서 알려 주지 않는다 (잊었는지 스스로 판단하게)
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TagPicker } from '@/components/Tags';
import { AddRow, Button, Card, Checkbox, Chip, ErrorText, Icon, IconButton, Page, SectionLabel, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { logEvent } from '@/lib/events';
import { genderLabel } from '@/lib/grammar';
import { useSaveSetting } from '@/lib/prefs';
import { useProfile } from '@/lib/profile';
import { defineEdited } from '@/lib/review';
import { sentenceWith, shownReading } from '@/lib/text-match';
import { tagLabel, tagRef } from '@/lib/tags';

import { mainSense, setChecked } from './check';
import { DuplicateDialog } from './DuplicateDialog';
import { mergeInto, nameOf, renameDraft, sameDraft } from './edit';
import { EditSheet, type EditTarget } from './EditSheet';
import { ManualSheet } from './ManualSheet';
import { SavedRows } from './SavedRows';
import { SourceCard } from './SourceCard';
import { type Draft, POS_KO, type OutcomeProps, type SenseDraft, toDraft, toSelection, useConfirmSave, useDirty } from './model';

export function Picker({ capture, top, onClose, leaving, onDirty }: OutcomeProps) {
  const c = useColors();
  const hideEasy = useProfile().profile.hide_easy;
  const saveSetting = useSaveSetting();
  const saved = capture.candidates.filter((x) => x.state === 'saved');
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    capture.candidates
      .filter((x) => x.state === 'pending')
      .map(toDraft)
      .map((d) => (saved.length ? { ...d, checked: false } : d)),
  );
  /** '쉬운 단어 가리기'를 저장하지 못한 이유 */
  const [hideError, setHideError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string[]>([]);
  const [manualOpen, setManualOpen] = useState(false);
  const { save, saving, saveError, result } = useConfirmSave(capture.id, onClose);
  /** 태그를 고치는 후보의 key */
  const [tagging, setTagging] = useState<string | null>(null);
  const [editing, setEditing] = useState<({ draftKey: string; senseKey: string } & EditTarget) | null>(null);

  const patch = (key: string, f: (d: Draft) => Draft) => setDrafts((ds) => ds.map((d) => (d.key === key ? f(d) : d)));
  const editingDraft = editing ? drafts.find((d) => d.key === editing.draftKey) : undefined;
  /** 표현을 몇 번 고쳐도 AI가 처음 뽑은 글자와 문장에서 찾는다 */
  const sourceOf = (d: Draft) => {
    const k = capture.candidates.find((x) => x.id === d.candidateId);
    return { expression: k?.expression ?? d.expression, sentence: k ? k.context_sentence : d.contextSentence };
  };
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
            {saved.length > 0 && !selections.length ? (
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
        <SourceCard capture={capture} highlight={[...saved.map((x) => x.expression), ...drafts.filter((d) => d.checked).map((d) => d.writtenAs ?? d.expression)]} />
        {saved.length > 0 && (
          <View>
            <SectionLabel>{t.capture.autoSaved.title}</SectionLabel>
            <SavedRows candidates={saved} />
          </View>
        )}
        <View style={{ gap: 12 }}>
          <SectionLabel
            right={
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
            }
          >
            {saved.length ? t.capture.autoSaved.more : t.capture.picker.candidatesLabel}
          </SectionLabel>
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
                onEditSense={(s) => setEditing({ draftKey: d.key, senseKey: s.key, word: nameOf(d), meaning: s.meaning, multi: d.senses.length > 1 })}
              />
            ))}
            {!visible.length && <T v="sub">{t.capture.picker.onlyEasy}</T>}
          </View>
          <AddRow label={t.capture.picker.addManual} onPress={() => setManualOpen(true)} />
        </View>
      </Page>

      <ManualSheet
        visible={manualOpen}
        onClose={() => setManualOpen(false)}
        drafts={drafts}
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

      <EditSheet
        target={editing}
        onClose={() => setEditing(null)}
        find={async (word, meaning) => {
          if (!editing || !editingDraft) return null;
          const same = sameDraft(drafts, word, editing.draftKey);
          if (same) {
            setRevealed((r) => [...r, same.key]);
            setDrafts((ds) => mergeInto(ds, editing.draftKey, same.key));
            setEditing(null);
            return 'merged';
          }
          const { expression, sentence } = sourceOf(editingDraft);
          return defineEdited(word, expression, sentence || null, meaning, capture.lang).catch(() => null);
        }}
        onWord={(word, meaning, found) => {
          if (!editing || !editingDraft) return;
          patch(editing.draftKey, (d) => renameDraft(d, word, meaning, found, sourceOf(editingDraft)));
          logEvent('sense_edited', { candidate_id: editingDraft.candidateId, where: 'review', fields: ['expression'] });
          setEditing(null);
        }}
        onMeaning={(meaning) => {
          if (!editing) return;
          if (meaning !== editing.meaning) {
            patch(editing.draftKey, (d) => ({
              ...d,
              checked: true,
              senses: d.senses.map((x) =>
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
  onEditSense: (sense: SenseDraft) => void;
}) {
  const multi = d.senses.length > 1;
  const main = mainSense(d.senses);
  // 저장하면 보이는 이름과 같게 기본형으로. 읽는 법도 기본형 기준이다
  const name = nameOf(d);
  const pos = d.pos ? (POS_KO[d.pos.toLowerCase()] ?? d.pos) : null;
  // 성은 뜻마다 다를 수 있어서(el capital / la capital) 문맥 뜻의 grammar.gender
  const g = genderLabel(main?.grammar, true);
  const gender = g ? `(${g})` : '';
  const subParts = [
    shownReading(main?.reading, name),
    pos ? `${pos}${gender}` : null,
    main ? `${multi ? `${(main.index ?? 0) + 1}. ` : ''}${main.meaning}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const cefr = main?.cefr ?? null;
  const toggle = () => onChange((x) => setChecked(x, !x.checked));

  return (
    <View>
      <Pressable
        onPress={multi ? () => onChange((x) => ({ ...x, expanded: !x.expanded })) : toggle}
        accessibilityRole={multi ? 'button' : 'checkbox'}
        accessibilityState={multi ? { expanded: d.expanded } : { checked: d.checked }}
        // 줄 전체가 하나로 묶여 안의 버튼을 따로 누를 수 없다 (VoiceOver) → 동작으로 준다
        accessibilityActions={multi ? [{ name: 'check', label: t.capture.picker.check }] : [{ name: 'edit', label: t.capture.editCandidate.title }]}
        onAccessibilityAction={() => (multi ? toggle() : main && onEditSense(main))}
        style={styles.candidate}
      >
        <Pressable onPress={toggle} hitSlop={12} accessibilityRole="checkbox" accessibilityState={{ checked: d.checked }}>
          <Checkbox checked={d.checked} />
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="item">{name}</T>
          {/* 뜻이 여럿이면 한 줄: 앞은 '…'로 줄이고 '뜻 N개'는 잘리지 않게 고정 (전체는 펼쳐서 봄).
              뜻이 하나면 펼칠 곳이 없으므로 뜻을 자르지 않고, 팁도 아래에 같이 보임 */}
          <View style={styles.subLine}>
            <T v="caption" numberOfLines={multi ? 1 : undefined} style={{ flex: 1 }}>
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
        {cefr && <T v="meta">{cefr}</T>}
        {/* 표현과 뜻 고치기 — 뜻이 하나면 행에서, 여럿이면 펼친 뜻마다 */}
        {!multi && main && <IconButton name="edit" label={t.capture.editCandidate.title} onPress={() => onEditSense(main)} />}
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
          <Chip tone="add" label={t.tags.add} accessibilityLabel={t.tags.edit} onPress={onEditTags} />
        </View>
      )}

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
                {/* 다른 뜻은 상태 문구 없음 — 기본 체크는 체크 표시로 이미 보임 */}
                {(s.inContext || s.tip) && (
                  <T v="caption">
                    {[s.inContext ? t.capture.picker.senseInContext : null, s.tip]
                      .filter(Boolean)
                      .join(' · ')}
                  </T>
                )}
              </View>
              <IconButton name="edit" label={t.capture.editCandidate.nth(i + 1)} onPress={() => onEditSense(s)} />
            </Pressable>
          ))}
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  candidate: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  chevron: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  senseRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 32, paddingBottom: 10 },
  subLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
