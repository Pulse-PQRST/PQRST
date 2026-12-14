// F9 9-4 편집 — TopBar('취소' · 편집 · '저장') · 기본형(수정 불가) · 품사·성 · 뜻별 아코디언(뜻 / 예문·출처 수정 불가)
//   저장하면 바뀐 뜻만 고친다. '+ 뜻 추가'는 시트의 '추가'를 누를 때 바로 저장 (편집 '취소'와 상관없음 — 12/15 사용자 요청으로
//   편집에도 다시 넣음, 시트 안내 문구로 알림. 12/13 UI 검토에선 헷갈린다고 상세에만 뒀었음)
//   품사·성과 Figma의 '설명' 칸은 DB 칸이 없거나 뜻마다 달라서 MVP에서는 보기만 — docs/questions.md
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { AddSenseSheet } from '@/components/AddSenseSheet';
import { AccordionHeader, AddRow, Card, ErrorText, Field, Input, Loading, Page, T, TopBar } from '@/components/ui';
import {
  type ExpressionDetail,
  fetchExpression,
  posLabel,
  shortDate,
  sourceLabel,
  updateSenseMeaning,
} from '@/lib/library';
import { errorMessage } from '@/lib/errors';
import { logEvent } from '@/lib/events';

export default function EditExpression() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<ExpressionDetail | null | undefined>(undefined);
  const [meanings, setMeanings] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(
    () =>
      fetchExpression(id)
        .then((d) => {
          setData(d);
          if (d) {
            setMeanings((m) => ({ ...Object.fromEntries(d.senses.map((s) => [s.id, s.meaning])), ...m }));
            setOpen((o) => o ?? d.senses[0]?.id ?? null);
          }
        })
        .catch((e) => setError(errorMessage(e))),
    [id],
  );

  useEffect(() => {
    load();
  }, [load]);

  const changed = data ? data.senses.filter((s) => (meanings[s.id] ?? s.meaning).trim() !== s.meaning) : [];
  const invalid = data ? data.senses.some((s) => !(meanings[s.id] ?? s.meaning).trim()) : true;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      for (const s of changed) {
        await updateSenseMeaning(s.id, meanings[s.id]);
        logEvent('sense_edited', { sense_id: s.id, where: 'detail' }); // 저장 뒤 9-4에서 뜻을 고침 (H2, §13.3)
      }
      router.back();
    } catch (e) {
      setError(errorMessage(e, '저장하지 못했어요'));
      setSaving(false);
    }
  };

  const top = (
    <TopBar
      title="편집"
      left={{ label: '취소', onPress: () => router.back() }}
      right={{ label: saving ? '저장 중…' : '저장', bold: true, onPress: save, disabled: saving || invalid || !changed.length }}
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
  return (
    <>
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
          return (
            <Card key={s.id} tone={isOpen ? 'strong' : 'outline'} style={{ paddingVertical: 4, gap: 0 }}>
              <AccordionHeader
                title={`뜻 ${i + 1} · ${meanings[s.id] ?? s.meaning}`}
                open={isOpen}
                onToggle={() => setOpen(isOpen ? null : s.id)}
              />
              {isOpen && (
                <View style={{ gap: 16, paddingBottom: 16 }}>
                  <Field label="뜻">
                    <Input
                      value={meanings[s.id] ?? s.meaning}
                      onChangeText={(t) => setMeanings((m) => ({ ...m, [s.id]: t }))}
                      maxLength={200}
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
                </View>
              )}
            </Card>
          );
        })}
        <AddRow label="+ 뜻 추가" onPress={() => setAdding(true)} />
      </Page>
      <AddSenseSheet
        expressionId={data.id}
        visible={adding}
        onClose={() => setAdding(false)}
        onAdded={() => {
          load();
          setOpen(null); // 새 뜻은 맨 아래 — 펼친 칸을 접어 바로 보이게
        }}
      />
    </>
  );
}
