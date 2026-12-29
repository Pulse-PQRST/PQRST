// 온보딩을 마친 뒤 한 화면 (테스트용) — 오른쪽 끝의 진짜 신고 손잡이를 바로 옆에서 가리킨다. 손잡이를 옮기면 따라간다
import { StyleSheet, View } from 'react-native';

import { Rise } from '@/components/Pop';
import { useReportPlace } from '@/components/ReportTab';
import { Icon, T, useColors } from '@/components/ui';
import { t } from '@/i18n';

/** 글을 손잡이 높이에 맞춰 놓는 칸 */
const ROOM = 240;

export function ReportStep() {
  const c = useColors();
  const { center, width } = useReportPlace();
  return (
    <View pointerEvents="none" style={[styles.row, { top: center - ROOM / 2, right: width + 6 }]}>
      <View style={styles.text}>
        <Rise delay={120} duration={420} y={16}>
          <T v="display">{t.onboarding.report.title}</T>
        </Rise>
        <Rise delay={260} duration={420} y={16}>
          <T v="text" style={{ color: c.sub }}>
            {t.onboarding.report.sub}
          </T>
        </Rise>
      </View>
      {/* 글을 읽은 뒤 손잡이 쪽으로 미끄러져 들어온다 */}
      <Rise delay={620} duration={420} x={-28} y={0}>
        <Icon name="forward" size={36} />
      </Rise>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { position: 'absolute', left: 20, height: ROOM, flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1, gap: 8 },
});
