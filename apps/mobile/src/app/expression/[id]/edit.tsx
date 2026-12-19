// F9 9-4 편집 — TopBar('취소' · 편집 · '저장') · 기본형(수정 불가) · 품사·성 · 뜻별 아코디언(뜻 · 팁 / 예문·출처 수정 불가)
//   바꾼 것은 모두 '저장'을 눌러야 반영된다: 뜻·팁 고치기, 뜻 삭제, '+ 뜻 추가'(적은 뜻은 아래에 '새 뜻'으로 쌓임).
//          '취소'하면 전부 버림. 바꾼 게 있으면 버리기 전에 한 번 묻는다('저장'은 묻지 않음). 뜻은 1개 이상 남아야 함 (다 지우려면 표현 삭제)
//   팁(AI가 단 쓰임 팁)도 여기서 고침. 품사·성은 DB 칸이 없거나 뜻마다 달라서 보기만
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AccordionHeader, AddRow, Card, ErrorText, Field, IconButton, Input, Loading, Page, T, TopBar, useColors } from '@/components/ui';
import {
  addSense,
  deleteSense,
  type ExpressionDetail,
  fetchExpression,
  posLabel,
  requestSenseItems,
  shortDate,
  sourceLabel,
  updateSense,
} from '@/lib/library';
import { ask } from '@/lib/ask';
import { useScreenBack } from '@/lib/back';
import { errorMessage } from '@/lib/errors';
import { logEvent } from '@/lib/events';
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

  const meaningOf = (s: { id: string; meaning: string }) => meanings[s.id] ?? s.meaning;
  const tipOf = (s: { id: string; tip: string | null }) => tips[s.id] ?? s.tip ?? '';
  const kept = data ? data.senses.filter((s) => !deleted.includes(s.id)) : [];
  const changed = kept.filter((s) => meaningOf(s).trim() !== s.meaning || tipOf(s).trim() !== (s.tip ?? ''));
  const dirty = changed.length > 0 || deleted.length > 0 || added.length > 0;
  const invalid = kept.some((s) => !meaningOf(s).trim()) || kept.length + added.length === 0;

  const cancel = async () => {
    if (dirty) {
      const discard = await ask('저장하지 않고 나갈까요?', '고친 뜻·팁, 삭제, 새로 추가한 뜻이 모두 반영되지 않아요.', '나가기', {
        destructive: true,
        cancel: '계속 편집',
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

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      for (const s of changed) {
        const patch: { meaning?: string; tip?: string | null } = {};
        if (meaningOf(s).trim() !== s.meaning) patch.meaning = meaningOf(s).trim();
        if (tipOf(s).trim() !== (s.tip ?? '')) patch.tip = tipOf(s).trim() || null;
        await updateSense(s.id, patch);
        logEvent('sense_edited', { sense_id: s.id, where: 'detail', fields: Object.keys(patch) }); // H2
      }
      for (const n of added) {
        const senseId = await addSense(id, n.meaning, n.example);
        // 하나씩 초안에서 뺌 — 중간에 실패해 다시 저장해도 이미 들어간 뜻을 또 넣지 않게
        removeDraftSense(id, n.key);
        setAdded(getDraftSenses(id));
        requestSenseItems(senseId); // 예문·AI 문제 (기다리지 않음)
      }
      for (const sid of deleted) {
        await deleteSense(sid);
        logEvent('sense_deleted', { sense_id: sid });
      }
      clearDraftSenses(id);
      router.back();
    } catch (e) {
      setError(errorMessage(e, '저장하지 못했어요'));
      setSaving(false);
      load();
    }
  };

  const top = (
    <TopBar
      title="편집"
      left={{ label: '취소', onPress: cancel }}
      right={{ label: saving ? '저장 중…' : '저장', bold: true, onPress: save, disabled: saving || invalid || !dirty }}
    />
  );

  if (data === undefined && !error) return <Loading />;
  if (!data)
    return (
      <Page top={top}>
        {error ? <ErrorText>{error}</ErrorText> : <T v="sub">찾을 수 없어요.</T>}
      </Page>
    );

  const first = data.senses[0];
  const lastOne = kept.length + added.length <= 1;
  return (
    <Page top={top}>
      {error && <ErrorText>{error}</ErrorText>}
      <Field label="기본형" locked>
        <Input value={data.base_form ?? data.text} editable={false} />
      </Field>
      <Field label="품사 · 성" locked>
        <Input value={(first && posLabel(first.pos, first.grammar)) || '—'} editable={false} />
      </Field>

      {data.senses.map((s, i) => {
        const ctx = data.contexts.find((x) => x.sense_id === s.id);
        const isOpen = open === s.id;
        if (deleted.includes(s.id))
          return (
            <Card key={s.id} tone="fill" style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
              <T v="sub" style={{ flex: 1, textDecorationLine: 'line-through' }}>
                뜻 {i + 1} · {s.meaning}
              </T>
              <Pressable onPress={() => setDeleted((d) => d.filter((x) => x !== s.id))} hitSlop={8} accessibilityRole="button">
                <T v="meta" style={{ color: c.text, textDecorationLine: 'underline' }}>
                  되돌리기
                </T>
              </Pressable>
            </Card>
          );
        return (
          <Card key={s.id} tone={isOpen ? 'strong' : 'outline'} style={{ paddingVertical: 4, gap: 0 }}>
            <AccordionHeader title={`뜻 ${i + 1} · ${meaningOf(s)}`} open={isOpen} onToggle={() => setOpen(isOpen ? null : s.id)} />
            {isOpen && (
              <View style={{ gap: 16, paddingBottom: 16 }}>
                <Field label="뜻">
                  <Input value={meaningOf(s)} onChangeText={(t) => setMeanings((m) => ({ ...m, [s.id]: t }))} maxLength={200} />
                </Field>
                <Field label="팁 (선택)">
                  <Input
                    value={tipOf(s)}
                    onChangeText={(t) => setTips((m) => ({ ...m, [s.id]: t }))}
                    placeholder="외우는 요령, 자주 같이 쓰는 말 등"
                    maxLength={200}
                    multiline
                    containerStyle={{ minHeight: 64 }}
                  />
                </Field>
                <Field label="예문 · 출처" locked>
                  <Input
                    value={
                      ctx
                        ? `${ctx.sentence ?? '(문맥 없음)'} · ${
                            ctx.source === 'llm_import' && ctx.source_app ? ctx.source_app : sourceLabel(ctx.source)
                          } ${shortDate(ctx.saved_at)}`
                        : '예문 없음'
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
                    {lastOne ? '뜻은 1개 이상 남아야 해요 (표현을 지우려면 상세 화면에서 삭제)' : '이 뜻 삭제'}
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
            <T v="item">새 뜻 · {n.meaning}</T>
            <T v="caption">{n.example ? `예문: ${n.example}` : '저장하면 추가돼요'}</T>
          </View>
          <IconButton
            name="close"
            label={`새 뜻 ${n.meaning} 빼기`}
            onPress={() => {
              removeDraftSense(id, n.key);
              setAdded(getDraftSenses(id));
            }}
          />
        </Card>
      ))}
      <AddRow
        label="+ 뜻 추가"
        onPress={() => router.push({ pathname: '/expression/[id]/add-sense', params: { id, draft: '1' } })}
      />
    </Page>
  );
}
