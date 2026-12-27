// F7 7-2 · 7-3 저장 뒤 중복 안내 — '이미 저장된 표현이에요' / '새 뜻이 추가됐어요' + 지난 문맥 보기
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Marked } from '@/components/Marked';
import { Button, Card, Dialog, ErrorText, Icon, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { a11yState } from '@/lib/a11y';
import { sourceLabel } from '@/lib/library';
import { shortDate } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { type ConfirmItem, fetchContexts } from '@/lib/review';
import { dots, shownForm } from '@/lib/text-match';
import { useReconnected } from '@/lib/use-connection';

/** onBack: Android 뒤로 버튼. 없으면 [확인]과 같다 */
export function DuplicateDialog({
  items,
  captureId,
  onOk,
  onBack = onOk,
  busy,
}: {
  items: ConfirmItem[];
  /** 방금 저장한 글. 지난 문맥에서 뺀다 */
  captureId: string;
  onOk: () => void;
  onBack?: () => void;
  busy?: boolean;
}) {
  const c = useColors();
  const dup = items.filter((i) => i.outcome !== 'new');
  // 새 뜻이 들어간 것까지 '이미 저장된 표현'이라고 하지 않게 나눠서 보인다
  const groups = [
    { title: t.capture.duplicate.resaved, items: dup.filter((i) => i.outcome === 'resaved') },
    {
      title: t.capture.duplicate.newSense,
      // 이미 있던 뜻도 같이 골랐을 수 있다. 추가된 뜻만 보인다
      items: dup.filter((i) => i.outcome === 'new_sense').map((i) => ({ ...i, senses: i.senses.filter((s) => s.outcome === 'new') })),
    },
  ].filter((g) => g.items.length);
  const [open, setOpen] = useState(false);

  return (
    <Dialog visible onClose={onBack}>
      {groups.map((g, n) => (
        <View key={g.title} style={{ gap: 12, marginTop: n ? 8 : 0 }}>
          <T v="heading">{g.title}</T>
          <View style={{ gap: 4 }}>
            {g.items.map((i) => (
              <T key={i.expression_id} v="text" style={{ color: c.sub, fontWeight: '500' }}>
                {dots([i.expression, ...i.senses.map((s, n) => `${i.senses.length > 1 ? `${n + 1}. ` : ''}${s.meaning}`)])}
              </T>
            ))}
          </View>
        </View>
      ))}
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        {...a11yState({ expanded: open })}
        style={styles.pastToggle}
      >
        <T v="sub" style={{ flex: 1, fontWeight: '500' }}>
          {open ? t.capture.duplicate.hidePast : t.capture.duplicate.showPast}
        </T>
        <View style={styles.chevron}>
          <Icon name={open ? 'up' : 'down'} />
        </View>
      </Pressable>
      {open &&
        dup.map((i) => (
          <View key={i.expression_id} style={{ gap: 4 }}>
            {dup.length > 1 && <T v="caption">{i.expression}</T>}
            <PastContexts expressionId={i.expression_id} expression={i.expression} captureId={captureId} max={dup.length > 1 ? 1 : 3} />
          </View>
        ))}
      <Button title={t.common.confirm} loading={busy} onPress={onOk} />
    </Dialog>
  );
}

/** 지난 문맥. 펼 때마다 새로 불러온다 */
function PastContexts({ expressionId, expression, captureId, max }: { expressionId: string; expression: string; captureId: string; max: number }) {
  const c = useColors();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof fetchContexts>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      fetchContexts(expressionId).then(
        (r) => {
          setRows(r.filter((x) => x.capture_id !== captureId).slice(0, max));
          setError(null);
        },
        (e) => setError(errorMessage(e)),
      ),
    [expressionId, captureId, max],
  );
  useEffect(() => {
    load();
  }, [load]);
  useReconnected(() => {
    if (!rows) load();
  });

  if (!rows) return error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator />;
  if (!rows.length) return <T v="caption">{t.capture.duplicate.noPast}</T>;
  return rows.map((r) => (
    <Card key={r.id} tone="fill" style={{ padding: 12, gap: 2, borderRadius: 8 }}>
      <T v="tiny" style={{ fontWeight: '500' }}>
        {shortDate(r.saved_at)} · {sourceLabel(r)}
      </T>
      {/* 자르지 않는다. 표현이 문장 뒤쪽에 있으면 잘린 부분에 들어가 안 보인다 */}
      <T v="sub" style={{ color: c.text }}>
        {r.sentence ? <Marked sentence={r.sentence} expressions={[shownForm(r, expression)]} /> : t.common.noContext}
      </T>
    </Card>
  ));
}

const styles = StyleSheet.create({
  chevron: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  pastToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
});
