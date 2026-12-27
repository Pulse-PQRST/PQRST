// F9 9-4 편집 — TopBar('취소' · 편집 · '저장') · 기본형(수정 불가) · 품사·성 · 뜻별 아코디언(뜻 · 팁 / 예문·출처 수정 불가)
//   바꾼 것은 모두 '저장'을 눌러야 반영된다: 뜻·팁 고치기, 뜻 삭제, '+ 뜻 추가'(적은 뜻은 아래에 '새 뜻'으로 쌓임).
//          '취소'하면 전부 버림. 바꾼 게 있으면 버리기 전에 한 번 묻는다('저장'은 묻지 않음). 뜻은 1개 이상 남아야 함 (다 지우려면 표현 삭제)
//   팁(AI가 단 쓰임 팁)도 여기서 고침. 품사·성은 DB 칸이 없거나 뜻마다 달라서 보기만
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AccordionHeader, AddRow, Card, ErrorText, Field, IconButton, Input, Loading, Page, T, TopBar, useColors } from '@/components/ui';
import { t } from '@/i18n';
import {
  addSense,
  deleteSense,
  type ExpressionDetail,
  fetchExpression,
  posLabel,
  requestSenseItems,
  restoreSense,
  shortDate,
  sourceLabel,
  updateSense,
} from '@/lib/library';
import { ask } from '@/lib/ask';
import { useClose, useScreenBack } from '@/lib/back';
import { errorMessage } from '@/lib/errors';
import { logEvent } from '@/lib/events';
import { genderLabel } from '@/lib/lang';
import { saveSenses } from '@/lib/sense-save';
import { useReconnected } from '@/lib/use-connection';
import { clearDraftSenses, type DraftSense, getDraftSenses, removeDraftSense } from '@/lib/sense-draft';

export default function EditExpression() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const [data, setData] = useState<ExpressionDetail | null | undefined>(undefined);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [tips, setTips] = useState<Record<string, string>>({});
  const [deleted, setDeleted] = useState<string[]>([]);
  // 지난번에 밀어서 닫은 편집의 초안은 버리고 시작 (초안은 이 편집 화면이 떠 있는 동안만)
  const [added, setAdded] = useState<DraftSense[]>(() => {
    clearDraftSenses(id);
    return [];
  });
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      fetchExpression(id)
        .then((d) => {
          setData(d);
          // 저장하다 실패했을 때 이미 지워진 뜻은 지울 목록에서 뺀다
          if (d) setDeleted((x) => x.filter((sid) => d.senses.some((s) => s.id === sid)));
          if (d) setOpen((o) => o ?? d.senses[0]?.id ?? null);
        })
        .catch((e) => setError(errorMessage(e))),
    [id],
  );

  // 뜻 추가 모달에서 돌아오면 새로 적은 뜻을 다시 읽음 (DB는 '저장' 때)
  useFocusEffect(
    useCallback(() => {
      if (data === undefined) load();
      setAdded(getDraftSenses(id));
    }, [id, data, load]),
  );

  // 처음부터 못 불러온 경우만. 고치던 것은 건드리지 않는다
  useReconnected(() => {
    if (data !== undefined) return;
    setError(null);
    load();
  });

  const meaningOf = (s: { id: string; meaning: string }) => meanings[s.id] ?? s.meaning;
  const tipOf = (s: { id: string; tip: string | null }) => tips[s.id] ?? s.tip ?? '';
  const kept = data ? data.senses.filter((s) => !deleted.includes(s.id)) : [];
  const changed = kept.filter((s) => meaningOf(s).trim() !== s.meaning || tipOf(s).trim() !== (s.tip ?? ''));
  const dirty = changed.length > 0 || deleted.length > 0 || added.length > 0;
  const invalid = kept.some((s) => !meaningOf(s).trim()) || kept.length + added.length === 0;

  const cancel = async () => {
    if (dirty) {
      const discard = await ask(t.expression.edit.discardTitle, t.expression.edit.discardMessage, t.expression.edit.discard, {
        destructive: true,
        cancel: t.expression.edit.keepEditing,
      });
      if (!discard) return;
    }
    clearDraftSenses(id);
    router.back();
  };
  // Android 뒤로 버튼도 '취소'와 같게 (바꾼 게 있으면 확인)
  useScreenBack(() => {
    cancel();
    return true;
  });

  const close = useClose();
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      for (const s of changed) {
        const patch: { meaning?: string; tip?: string | null } = {};
        if (meaningOf(s).trim() !== s.meaning) patch.meaning = meaningOf(s).trim();
        if (tipOf(s).trim() !== (s.tip ?? '')) patch.tip = tipOf(s).trim() || null;
        await updateSense(s.id, patch);
        if (patch.meaning) requestSenseItems(s.id); // 옛 뜻으로 만든 AI 문제는 DB가 빼 두었다. 새로 만든다 (기다리지 않음)
        logEvent('sense_edited', { sense_id: s.id, where: 'detail', fields: Object.keys(patch) }); // H2
      }
      await saveSenses(added, deleted, {
        add: async (n) => {
          const senseId = await addSense(id, n.meaning, n.example);
          // 하나씩 초안에서 뺌 — 중간에 실패해 다시 저장해도 이미 들어간 뜻을 또 넣지 않게
          removeDraftSense(id, n.key);
          setAdded(getDraftSenses(id));
          requestSenseItems(senseId); // 예문·AI 문제 (기다리지 않음)
        },
        remove: deleteSense,
        restore: restoreSense,
      });
      for (const sid of deleted) logEvent('sense_deleted', { sense_id: sid });
      clearDraftSenses(id);
      close();
    } catch (e) {
      setError(errorMessage(e, t.errors.saveFailed));
      setSaving(false);
      load();
    }
  };

  const top = (
    <TopBar
      title={t.common.edit}
      left={{ label: t.common.cancel, onPress: cancel }}
      right={{ label: saving ? t.expression.edit.saving : t.common.save, bold: true, onPress: save, disabled: saving || invalid || !dirty }}
    />
  );

  if (data === undefined && !error) return <Loading />;
  if (!data)
    return (
      <Page top={top}>
        {error ? <ErrorText>{error}</ErrorText> : <T v="sub">{t.errors.notFound}</T>}
      </Page>
    );

  const first = data.senses[0];
  const lastOne = kept.length + added.length <= 1;
  return (
    <Page top={top}>
      {error && <ErrorText>{error}</ErrorText>}
      <Field label={t.expression.edit.baseForm} locked>
        <Input value={data.base_form ?? data.text} editable={false} />
      </Field>
      <Field label={genderLabel(first?.grammar) ? t.expression.edit.posGender : t.expression.edit.pos} locked>
        <Input value={(first && posLabel(first.pos, first.grammar)) || '—'} editable={false} />
      </Field>

      {data.senses.map((s, i) => {
        const ctx = data.contexts.find((x) => x.sense_id === s.id);
        const isOpen = open === s.id;
        if (deleted.includes(s.id))
          return (
            <Card key={s.id} tone="fill" style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
              <T v="sub" style={{ flex: 1, textDecorationLine: 'line-through' }}>
                {t.expression.edit.senseTitle(i + 1, s.meaning)}
              </T>
              <Pressable onPress={() => setDeleted((d) => d.filter((x) => x !== s.id))} hitSlop={8} accessibilityRole="button">
                <T v="meta" style={{ color: c.text, textDecorationLine: 'underline' }}>
                  {t.common.undo}
                </T>
              </Pressable>
            </Card>
          );
        return (
          <Card key={s.id} tone={isOpen ? 'strong' : 'outline'} style={{ paddingVertical: 4, gap: 0 }}>
            <AccordionHeader title={t.expression.edit.senseTitle(i + 1, meaningOf(s))} open={isOpen} onToggle={() => setOpen(isOpen ? null : s.id)} />
            {isOpen && (
              <View style={{ gap: 16, paddingBottom: 16 }}>
                <Field label={t.expression.meaning}>
                  <Input value={meaningOf(s)} onChangeText={(text) => setMeanings((m) => ({ ...m, [s.id]: text }))} maxLength={200} />
                </Field>
                <Field label={t.expression.edit.tipLabel}>
                  <Input
                    value={tipOf(s)}
                    onChangeText={(text) => setTips((m) => ({ ...m, [s.id]: text }))}
                    placeholder={t.expression.edit.tipPlaceholder}
                    maxLength={200}
                    multiline
                    containerStyle={{ minHeight: 64 }}
                  />
                </Field>
                <Field label={t.expression.edit.exampleSource} locked>
                  <Input
                    value={
                      ctx
                        ? `${ctx.sentence ?? t.common.noContext} · ${
                            ctx.source === 'llm_import' && ctx.source_app ? ctx.source_app : sourceLabel(ctx.source)
                          } ${shortDate(ctx.saved_at)}`
                        : t.expression.noExample
                    }
                    editable={false}
                    numberOfLines={1}
                  />
                </Field>
                <Pressable
                  onPress={() => setDeleted((d) => [...d, s.id])}
                  disabled={lastOne}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: lastOne }}
                  hitSlop={8}
                  style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}
                >
                  <T v="meta" style={{ color: lastOne ? c.hint : c.error, fontSize: 14 }}>
                    {lastOne ? t.expression.edit.keepOneSense : t.expression.edit.deleteSense}
                  </T>
                </Pressable>
              </View>
            )}
          </Card>
        );
      })}

      {added.map((n) => (
        <Card key={n.key} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="item">{t.expression.edit.newSense(n.meaning)}</T>
            <T v="caption">{n.example ? t.expression.edit.newSenseExample(n.example) : t.expression.edit.addedOnSave}</T>
          </View>
          <IconButton
            name="close"
            label={t.expression.edit.removeNewSense(n.meaning)}
            onPress={() => {
              removeDraftSense(id, n.key);
              setAdded(getDraftSenses(id));
            }}
          />
        </Card>
      ))}
      <AddRow
        label={t.expression.addSenseRow}
        onPress={() => router.push({ pathname: '/expression/[id]/add-sense', params: { id, draft: '1' } })}
      />
    </Page>
  );
}
