// iOS 컨트롤 — Android(·웹)는 NativeControls.tsx. 같은 이름·같은 props
//   하루 문제 개수: 두 플랫폼 같은 납작한 슬라이더(StepSlider — 눈금·햅틱). 12/17: Liquid Glass 슬라이더 대신
//   시간: SwiftUI DatePicker(@expo/ui, 누르면 iOS 시간 휠) — 5분 단위로 맞춰 저장
import { DatePicker, Host } from '@expo/ui/swift-ui';
import { labelsHidden } from '@expo/ui/swift-ui/modifiers';

import { QUIZ_MAX, QUIZ_MIN, QUIZ_STEP } from '@/lib/prefs';

import { StepSlider } from './StepSlider';

/** 하루 문제 개수 — 5~30, 5 단위 */
export function QuizSizeSlider({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  return (
    <StepSlider
      value={value}
      min={QUIZ_MIN}
      max={QUIZ_MAX}
      step={QUIZ_STEP}
      onCommit={onCommit}
      label="하루 문제 개수"
      valueText={(v) => `${v}문제`}
    />
  );
}

function toDate(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

/** "HH:MM" — 5분 단위로 맞춤 */
export function toHHMM(d: Date): string {
  const total = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5;
  const h = Math.floor(total / 60) % 24;
  return `${String(h).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** 시간 하나 — 누르면 iOS 시간 휠 */
export function TimePicker({ value, onChange }: { value: string; onChange: (hhmm: string) => void }) {
  return (
    <Host matchContents>
      <DatePicker
        selection={toDate(value)}
        displayedComponents={['hourAndMinute']}
        modifiers={[labelsHidden()]}
        onDateChange={(d) => onChange(toHHMM(d))}
      />
    </Host>
  );
}

/** 배열에서 하나를 옮긴 새 배열 */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const copy = [...list];
  const [x] = copy.splice(from, 1);
  copy.splice(Math.max(0, Math.min(copy.length, to)), 0, x);
  return copy;
}
