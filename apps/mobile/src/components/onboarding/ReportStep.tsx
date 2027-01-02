// 온보딩을 마친 뒤 한 화면 (테스트용) — 오른쪽 끝의 진짜 신고 손잡이를 바로 옆에서 가리킨다. 손잡이를 옮기면 따라간다
//   위쪽에서는 마스코트들이 벌레를 잡는다 (BugHunt.tsx)
import { useState } from 'react';
import { StyleSheet, useColorScheme, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BugHunt, HAZARD, TAPE } from '@/components/onboarding/BugHunt';
import { Rise } from '@/components/Pop';
import { useReportLimit, useReportPlace } from '@/components/ReportTab';
import { Icon, T, useColors } from '@/components/ui';
import { t } from '@/i18n';
import { HUNT_W } from '@/lib/mascot-bugs';

/** 글을 손잡이 높이에 맞춰 놓는 칸 */
const ROOM = 240;

export function ReportStep() {
  const c = useColors();
  const { center, width } = useReportPlace();
  const [textHeight, setTextHeight] = useState(0);
  const [signHeight, setSignHeight] = useState(32);
  const insets = useSafeAreaInsets();
  const scale = 0.9 * Math.min(useWindowDimensions().width / HUNT_W, 1.15);
  const floor = insets.top + BACK_BOTTOM + PHONE_TOP * scale;
  // 손잡이를 올리면 글도 따라 올라온다. 글이 표지판 밑에 닿는 데까지만 올라가게 한다
  const highest = floor + TAPE + HANG + signHeight + GAP + textHeight / 2;
  useReportLimit(highest);
  return (
    <>
      {textHeight > 0 && center > highest - 1 && <Site floor={floor} scale={scale} onSign={setSignHeight} />}
      <View pointerEvents="none" style={[styles.row, { top: center - ROOM / 2, right: width + 6 }]}>
        <View style={styles.text} onLayout={(e) => setTextHeight(e.nativeEvent.layout.height)}>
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
    </>
  );
}

/** 뒤로 버튼 아래에서 바닥의 줄까지, 그림 칸 기준. 작은 폰 그림이 버튼 바로 아래에 온다 */
const PHONE_TOP = 62;
const BACK_BOTTOM = 44;
const HANG = 12;
/** 표지판과 글 사이 */
const GAP = 12;

/** 벌레 잡는 그림과 그 아래에 매단 표지판. 글을 더 내릴 수 없을 만큼 좁으면 (작은 화면에 큰 글씨) 그리지 않는다 */
function Site({ floor, scale, onSign }: { floor: number; scale: number; onSign: (height: number) => void }) {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  return (
    <View pointerEvents="none" style={[styles.site, { top: floor }]}>
      <BugHunt scale={scale} />
      <View style={styles.hang}>
        <View style={[styles.strap, { left: 16 }]} />
        <View style={[styles.strap, { right: 16 }]} />
        <View
          onLayout={(e) => onSign(e.nativeEvent.layout.height)}
          style={[styles.sign, { backgroundColor: dark ? '#111111' : c.bg }]}
        >
          <T v="item" style={{ fontSize: 14, color: dark ? HAZARD : c.text }}>
            {`!  ${t.onboarding.report.testing}`}
          </T>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { position: 'absolute', left: 20, height: ROOM, flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1, gap: 8 },
  site: { position: 'absolute', left: 0, right: 0 },
  hang: { alignSelf: 'flex-start', marginLeft: 20, paddingTop: HANG },
  strap: { position: 'absolute', top: 0, width: 2, height: HANG, backgroundColor: HAZARD },
  sign: { borderWidth: 1.5, borderColor: HAZARD, borderRadius: 7, paddingHorizontal: 10, paddingVertical: 5 },
});
