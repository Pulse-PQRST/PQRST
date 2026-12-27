import { StyleSheet, View } from 'react-native';

import { T } from '@/components/ui';
import { t } from '@/i18n';
import type { Candidate } from '@/lib/review';
import { dots, shownReading } from '@/lib/text-match';

/** 이미 저장된 후보 — 표현, 읽는 법 · 문맥 뜻(없으면 첫 뜻), ✓ */
export function SavedRows({ candidates }: { candidates: Candidate[] }) {
  return candidates.map((x) => {
    const name = x.base_form ?? x.expression;
    const sense = x.senses.find((s) => s.in_context) ?? x.senses[0];
    return (
      <View key={x.id} style={styles.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="item">{name}</T>
          <T v="caption">{dots([shownReading(sense?.reading, name), sense?.meaning]) || t.common.saved}</T>
        </View>
        <T v="meta">✓</T>
      </View>
    );
  });
}

const styles = StyleSheet.create({
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
});
