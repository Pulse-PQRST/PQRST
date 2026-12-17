// 알림 설정 부품 — 설정(9-5)과 온보딩 알림 단계가 같이 쓴다 (12/17 알림 개편, 피드백 9·10번)
//   하루 알림 횟수: 적게(2) ~ 많이(5), 기본 2 — 하루 최대 횟수(상한). 학습한 날은 더 적게 감
//   방해 금지 시간: 기본 23:00~08:00, 항상 켜짐. 일반 알림은 방해 금지가 끝난 뒤 ~ 21:00, Streak 알림도 방해 금지를 피함
import { View } from 'react-native';

import { DAILY_MAX, DAILY_MIN } from '@/lib/notify-plan';

import { TimePicker } from './NativeControls';
import { StepSlider } from './StepSlider';
import { Sheet, T, useColors } from './ui';

export function DailyCountSlider({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  return (
    <StepSlider
      value={value}
      min={DAILY_MIN}
      max={DAILY_MAX}
      step={1}
      onCommit={onCommit}
      label="하루 알림 횟수"
      valueText={(v) => `하루 ${v}번`}
      minLabel="적게"
      maxLabel="많이"
    />
  );
}

export function QuietSheet({
  visible,
  onClose,
  quiet,
  onChange,
}: {
  visible: boolean;
  onClose: () => void;
  quiet: [string, string];
  onChange: (q: [string, string]) => void;
}) {
  const c = useColors();
  return (
    <Sheet visible={visible} onClose={onClose} title="방해 금지 시간">
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52 }}>
          <T v="item" style={{ flex: 1 }}>
            시작
          </T>
          <TimePicker value={quiet[0]} onChange={(v) => onChange([v, quiet[1]])} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, borderTopWidth: 0.5, borderTopColor: c.line }}>
          <T v="item" style={{ flex: 1 }}>
            끝
          </T>
          <TimePicker value={quiet[1]} onChange={(v) => onChange([quiet[0], v])} />
        </View>
      </View>
      <T v="caption">이 시간에는 알림을 보내지 않아요. 복습 알림은 방해 금지가 끝난 뒤부터 21시 사이에 가요</T>
    </Sheet>
  );
}
