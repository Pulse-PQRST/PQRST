import { StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';
import { t } from '@/i18n';
import type { Candidate } from '@/lib/review';

/** 이미 저장된 후보 — 표현, 문맥 뜻(없으면 첫 뜻), ✓ */
export function SavedRows({ candidates }: { candidates: Candidate[] }) {
  return candidates.map((x) => (
    <View key={x.id} style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="item">{x.base_form ?? x.expression}</T>
        <T v="caption">{(x.senses.find((s) => s.in_context) ?? x.senses[0])?.meaning || t.common.saved}</T>
      </View>
      <T v="meta">✓</T>
    </View>
  ));
}

const styles = StyleSheet.create({
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
});
