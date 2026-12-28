// 알림 설정 부품. 설정(9-5)과 온보딩 알림 단계가 같이 쓴다
//   하루 알림 횟수: 적게(2) ~ 많이(5), 기본 2 — 하루 최대 횟수(상한). 학습한 날은 더 적게 감
//   방해 금지 시간: 기본 23:00~08:00, 항상 켜짐. 일반 알림은 방해 금지가 끝난 뒤 ~ 21:00, Streak 알림도 방해 금지를 피함
import { View } from 'react-native';

import { t } from '@/i18n';
import { DAILY_MAX, DAILY_MIN } from '@/lib/notify-plan';

import { TimePicker } from './TimePicker';
import { StepSlider } from './StepSlider';
import { ErrorText, Sheet, T, useColors } from './ui';

export function DailyCountSlider({ value, onCommit }: { value: number; onCommit: (v: number) => Promise<boolean> | void }) {
  return (
    <StepSlider
      value={value}
      min={DAILY_MIN}
      max={DAILY_MAX}
      step={1}
      onCommit={onCommit}
      label={t.settings.notifications.dailyCount}
      valueText={t.settings.notifications.dailyCountValue}
      minLabel={t.settings.notifications.fewer}
      maxLabel={t.settings.notifications.more}
    />
  );
}

export function QuietSheet({
  visible,
  onClose,
  quiet,
  onChange,
  error,
}: {
  visible: boolean;
  onClose: () => void;
  quiet: [string, string];
  /** 저장하지 못했으면 false → 고른 시각을 되돌린다 */
  onChange: (side: 'start' | 'end', hhmm: string) => Promise<boolean> | void;
  error?: string | null;
}) {
  const c = useColors();
  return (
    <Sheet visible={visible} onClose={onClose} title={t.settings.notifications.quiet}>
      {/* 시간 버튼이 커서, 가장 큰 글씨에서 라벨이 버튼에 붙지 않게 조금만 키운다 */}
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 6 }}>
          <T v="item" maxFontSizeMultiplier={2.5} style={{ flex: 1 }}>
            {t.settings.notifications.quietStart}
          </T>
          <TimePicker label={t.settings.notifications.quietStart} value={quiet[0]} onChange={(v) => onChange('start', v)} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 6, borderTopWidth: 0.5, borderTopColor: c.line }}>
          <T v="item" maxFontSizeMultiplier={2.5} style={{ flex: 1 }}>
            {t.settings.notifications.quietEnd}
          </T>
          <TimePicker label={t.settings.notifications.quietEnd} value={quiet[1]} onChange={(v) => onChange('end', v)} />
        </View>
      </View>
      <T v="caption">{t.settings.notifications.quietHint}</T>
      {error && <ErrorText>{error}</ErrorText>}
    </Sheet>
  );
}
