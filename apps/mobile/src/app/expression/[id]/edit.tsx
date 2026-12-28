// F9 9-4 편집 — TopBar('취소' · 편집 · '저장') · 기본형(수정 불가) · 품사·성 · 뜻별 아코디언(뜻 · 팁 / 예문·출처 수정 불가)
//   바꾼 것은 모두 '저장'을 눌러야 반영된다: 뜻·팁 고치기, 뜻 삭제, '+ 뜻 추가'(적은 뜻은 아래에 '새 뜻'으로 쌓임).
//          '취소'하면 전부 버림. 바꾼 게 있으면 버리기 전에 한 번 묻고('저장'은 묻지 않음), 아래로 밀어 닫지는 못한다. 뜻은 1개 이상 남아야 함 (다 지우려면 표현 삭제)
//   팁(AI가 단 쓰임 팁)도 여기서 고침. 품사·성은 DB 칸이 없거나 뜻마다 달라서 보기만
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AccordionHeader, AddRow, Button, Card, ErrorText, Field, IconButton, Input, Loading, Page, ReadOnly, T, TopBar, useColors } from '@/components/ui';
import { t } from '@/i18n';
import {
  addSense,
  deleteSense,
  type ExpressionDetail,
  fetchExpression,
  posLabel,
  requestSenseItems,
  sourceLabel,
  updateSense,
} from '@/lib/library';
import { libraryChanged } from '@/lib/library-changes';
import { shortDate } from '@/lib/dates';
import { ask } from '@/lib/ask';
import { useClose, useScreenBack } from '@/lib/back';
import { errorMessage } from '@/lib/errors';
import { logEvent } from '@/lib/events';
import { genderLabel } from '@/lib/grammar';
import { openScreen } from '@/lib/open-screen';
import { editedSense, repeatedMeaning, type SenseEdit, sensePatch } from '@/lib/sense-edit';
import { useReconnected } from '@/lib/use-connection';
import { clearDraftSenses, type DraftSense, getDraftSenses, removeDraftSense } from '@/lib/sense-draft';

export default function EditExpression() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const [data, setData] = useState<ExpressionDetail | null | undefined>(undefined);
  const [edits, setEdits] = useState<Record<string, SenseEdit>>({});
  const [deleted, setDeleted] = useState<string[]>([]);
  // 지난번 편집에서 남은 초안은 버리고 시작 (초안은 이 편집 화면이 떠 있는 동안만)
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
          if (!d) {
            // 다른 기기에서 표현을 지웠다. 고치던 것도 둘 곳이 없다
            clearDraftSenses(id);
            setAdded([]);
            setDeleted([]);
          }
          // 저장하다 실패했을 때 이미 지워진 뜻은 지울 목록에서 뺀다
          if (d) setDeleted((x) => x.filter((sid) => d.senses.some((s) => s.id === sid)));
          if (d) setOpen((o) => o ?? d.senses[0]?.id ?? null);
          return d;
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

  const retry = () => {
    setError(null);
    load();
  };
  // 처음부터 못 불러온 경우만. 고치던 것은 건드리지 않는다
  useReconnected(() => {
    if (data === undefined) retry();
  });

  // 저장하지 못한 까닭은 무엇이든 고치면 지운다. 문제가 된 뜻을 지운 뒤에도 남아 있지 않게
  const edit = (senseId: string, e: SenseEdit) => {
    setError(null);
    setEdits((all) => ({ ...all, [senseId]: { ...all[senseId], ...e } }));
  };
  const changeDeleted = (next: (d: string[]) => string[]) => {
    setError(null);
    setDeleted(next);
  };
  const kept = data ? data.senses.filter((s) => !deleted.includes(s.id)) : [];
  const changed = kept.flatMap((s) => {
    const patch = sensePatch(s, edits[s.id]);
    return patch ? [{ id: s.id, patch }] : [];
  });
  const dirty = changed.length > 0 || deleted.length > 0 || added.length > 0;
  /** 저장하면 남는 뜻 수 */
  const count = kept.length + added.length;
  /** 고친 뜻이 이 표현의 다른 뜻과 같으면 그 뜻 */
  const repeated = repeatedMeaning(
    kept.map((s) => ({ meaning: editedSense(s, edits[s.id]).meaning, changed: changed.some((x) => x.id === s.id && x.patch.meaning !== undefined) })),
    added.map((n) => n.meaning),
  );
  const invalid = repeated !== null || kept.some((s) => !editedSense(s, edits[s.id]).meaning.trim()) || count === 0;

  const cancel = async () => {
    if (saving) return; // 이미 보낸 것은 버릴 수 없다. 끝나면 스스로 닫힌다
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
  const finish = () => {
    clearDraftSenses(id);
    libraryChanged({ edited: id });
    close();
  };
  const save = async () => {
    setSaving(true);
    setError(null);
    /** 고친 것을 하나라도 보냈는지 */
    let sent = false;
    /** 저장된 것을 확인한 뜻 */
    const done = new Set<string>();
    const saved = ({ id: senseId, patch }: (typeof changed)[number]) => {
      done.add(senseId);
      if (patch.meaning) requestSenseItems(senseId); // 옛 뜻으로 만든 AI 문제는 DB가 빼 두었다. 새로 만든다 (기다리지 않음)
      logEvent('sense_edited', { sense_id: senseId, where: 'detail', fields: Object.keys(patch) }); // H2
    };
    try {
      // 그사이 다른 기기에서 지운 뜻은 고쳐도 조용히 버려지고, 남은 뜻까지 지우면 뜻이 없는 표현이 된다
      const now = await fetchExpression(id);
      if (!now || kept.some((s) => !now.senses.some((x) => x.id === s.id))) {
        await load();
        setError(now ? t.expression.edit.changedElsewhere : null);
        setSaving(false);
        return;
      }
      sent = true;
      for (const x of changed) {
        await updateSense(x.id, x.patch);
        saved(x);
      }
      for (const n of added) {
        const senseId = await addSense(id, n.meaning, n.example, deleted);
        // 하나씩 초안에서 뺌 — 중간에 실패해 다시 저장해도 이미 들어간 뜻을 또 넣지 않게
        removeDraftSense(id, n.key);
        setAdded(getDraftSenses(id));
        requestSenseItems(senseId); // 예문·AI 문제 (기다리지 않음)
      }
      // 지운 뜻은 되살릴 수 없어서 맨 마지막에 지운다
      for (const sid of deleted) {
        await deleteSense(sid);
        logEvent('sense_deleted', { sense_id: sid });
      }
      finish();
    } catch (e) {
      const reload = load();
      // 서버에는 저장됐는데 답만 받지 못했을 수 있다. 그대로 두면 더 저장할 것이 없어 '저장'이 꺼진 채 오류만 남는다
      const now = sent ? await reload : null;
      if (now) {
        const applied = changed.filter((x) => now.senses.some((s) => s.id === x.id && !sensePatch(s, edits[x.id])));
        applied.filter((x) => !done.has(x.id)).forEach(saved);
        for (const n of getDraftSenses(id)) {
          const made = now.senses.find((s) => s.meaning === n.meaning.trim() && !data?.senses.some((x) => x.id === s.id));
          if (!made) continue;
          removeDraftSense(id, n.key);
          requestSenseItems(made.id);
        }
        setAdded(getDraftSenses(id));
        const toDelete = now.senses.some((s) => deleted.includes(s.id));
        if (applied.length === changed.length && !toDelete && !getDraftSenses(id).length) return finish();
      }
      setError(errorMessage(e, t.errors.saveFailedRetry));
      setSaving(false);
    }
  };

  const top = (
    <>
      {/* 바꾼 것이 있으면 아래로 밀어도 닫히지 않는다. 고친 것이 묻지도 않고 사라지지 않게 '취소'로만 나간다 */}
      <Stack.Screen options={{ gestureEnabled: !dirty && !saving }} />
      <TopBar
        inModal
        title={t.common.edit}
        left={{ label: t.common.cancel, onPress: cancel, disabled: saving }}
        right={{ label: saving ? t.expression.edit.saving : t.common.save, bold: true, onPress: save, disabled: saving || invalid || !dirty }}
      />
    </>
  );

  if (data === undefined && !error) return <Loading top={top} />;
  if (!data)
    return (
      <Page top={top}>
        {error ? (
          <>
            <ErrorText>{error}</ErrorText>
            <Button title={t.common.retry} kind="secondary" onPress={retry} />
          </>
        ) : (
          <T v="sub">{t.errors.notFound}</T>
        )}
      </Page>
    );

  const first = data.senses[0];
  const lastOne = count <= 1;
  return (
    <Page
      locked={saving}
      top={
        // 아래로 내려가 고치는 중에도 보이게 상단 바에 붙인다
        <>
          {top}
          {(error || repeated !== null) && (
            <View style={{ paddingHorizontal: 20, paddingVertical: 12, gap: 4 }}>
              {error && <ErrorText>{error}</ErrorText>}
              {repeated !== null && <ErrorText>{t.expression.addSense.exists(repeated)}</ErrorText>}
            </View>
          )}
        </>
      }
    >
      <Field label={t.expression.edit.baseForm} locked>
        <ReadOnly value={data.base_form ?? data.text} />
      </Field>
      <Field label={genderLabel(first?.grammar) ? t.expression.edit.posGender : t.expression.edit.pos} locked>
        <ReadOnly value={(first && posLabel(first.pos, first.grammar)) || '—'} />
      </Field>

      {data.senses.map((s, i) => {
        const ctx = data.contexts.find((x) => x.sense_id === s.id);
        const isOpen = open === s.id;
        const now = editedSense(s, edits[s.id]);
        if (deleted.includes(s.id))
          return (
            <Card key={s.id} tone="fill" style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
              <T v="sub" style={{ flex: 1, textDecorationLine: 'line-through' }}>
                {t.expression.edit.senseTitle(i + 1, s.meaning)}
              </T>
              <Pressable
                onPress={() => changeDeleted((d) => d.filter((x) => x !== s.id))}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t.expression.edit.undoLabel(i + 1)}
              >
                <T v="meta" style={{ color: c.text, textDecorationLine: 'underline' }}>
                  {t.common.undo}
                </T>
              </Pressable>
            </Card>
          );
        return (
          <Card key={s.id} tone={isOpen ? 'strong' : 'outline'} style={{ paddingVertical: 4, gap: 0 }}>
            <AccordionHeader title={t.expression.edit.senseTitle(i + 1, now.meaning)} open={isOpen} onToggle={() => setOpen(isOpen ? null : s.id)} />
            {isOpen && (
              <View style={{ gap: 16, paddingBottom: 16 }}>
                <Field label={t.expression.meaning}>
                  <Input value={now.meaning} onChangeText={(meaning) => edit(s.id, { meaning })} maxLength={200} />
                  {!now.meaning.trim() && <ErrorText>{lastOne ? t.expression.edit.needSense : t.expression.edit.meaningRequired}</ErrorText>}
                </Field>
                <Field label={t.expression.edit.tipLabel}>
                  <Input
                    value={now.tip}
                    onChangeText={(tip) => edit(s.id, { tip })}
                    placeholder={t.expression.edit.tipPlaceholder}
                    maxLength={200}
                    multiline
                    containerStyle={{ minHeight: 64 }}
                  />
                </Field>
                <Field label={t.expression.edit.exampleSource} locked>
                  <ReadOnly
                    value={
                      ctx
                        ? `${ctx.sentence ?? t.common.noContext} · ${sourceLabel(ctx)} ${shortDate(ctx.saved_at)}`
                        : t.expression.noExample
                    }
                  />
                </Field>
                <Pressable
                  onPress={() => changeDeleted((d) => [...d, s.id])}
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
            flush
            name="close"
            label={t.expression.edit.removeNewSense(n.meaning)}
            onPress={() => {
              setError(null);
              removeDraftSense(id, n.key);
              setAdded(getDraftSenses(id));
            }}
          />
        </Card>
      ))}
      {count === 0 && <ErrorText>{t.expression.edit.needSense}</ErrorText>}
      <AddRow
        label={t.expression.addSenseRow}
        onPress={() => openScreen({ pathname: '/expression/[id]/add-sense', params: { id, draft: '1' } })}
      />
    </Page>
  );
}
