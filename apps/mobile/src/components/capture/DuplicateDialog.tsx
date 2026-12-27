// F7 7-2 · 7-3 저장 뒤 중복 안내 — '이미 저장된 표현이에요.' / '새 뜻이 추가됐어요' + 지난 문맥 보기
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Marked } from '@/components/Marked';
import { Button, Card, Dialog, Icon, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { sourceLabel } from '@/lib/library';
import { shortDate } from '@/lib/dates';
import { type ConfirmItem, fetchContexts } from '@/lib/review';
import { formIn } from '@/lib/text-match';

/** onBack: Android 뒤로 버튼. 없으면 [확인]과 같다 */
export function DuplicateDialog({
  items,
  captureId,
  onOk,
  onBack = onOk,
}: {
  items: ConfirmItem[];
  /** 방금 저장한 글. 지난 문맥에서 뺀다 */
  captureId: string;
  onOk: () => void;
  onBack?: () => void;
}) {
  const c = useColors();
  const dup = items.filter((i) => i.outcome !== 'new');
  const resaved = dup.some((i) => i.outcome === 'resaved');
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof fetchContexts>> | null>(null);

  const firstId = dup[0]?.expression_id;
  useEffect(() => {
    if (open && firstId)
      fetchContexts(firstId)
        .then((r) => setRows(r.filter((x) => x.capture_id !== captureId).slice(0, 3)))
        .catch(() => setRows([]));
  }, [open, firstId, captureId]);

  return (
    <Dialog visible onClose={onBack}>
      <T v="heading">{resaved ? t.capture.duplicate.resaved : t.capture.duplicate.newSense}</T>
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
          {open ? t.capture.duplicate.hidePast : t.capture.duplicate.showPast}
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
              {shortDate(r.saved_at)} · {sourceLabel(r)}
            </T>
            <T v="sub" style={{ color: c.text }} numberOfLines={1}>
              {r.sentence ? <Marked sentence={r.sentence} expressions={[formIn(r.sentence, r.quiz_items) ?? dup[0]?.expression]} /> : t.common.noContext}
            </T>
          </Card>
        ))}
      {open && rows?.length === 0 && <T v="caption">{t.capture.duplicate.noPast}</T>}
      <Button title={t.common.confirm} onPress={onOk} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  chevron: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  pastToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
});
