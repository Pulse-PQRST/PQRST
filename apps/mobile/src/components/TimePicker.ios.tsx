// 시간 고르기 (iOS) — SwiftUI DatePicker(@expo/ui). 누르면 iOS 시간 휠이 뜨고, 값은 5분 단위로 맞춰 돌려준다
//   Android는 TimePicker.tsx (직접 만든 시·분 휠). 두 파일은 같은 이름·같은 props
import { DatePicker, Host } from '@expo/ui/swift-ui';
import { labelsHidden } from '@expo/ui/swift-ui/modifiers';

import { toHHMM } from '@/lib/notify-plan';

function toDate(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d;
}

/** Date → "HH:MM", 5분 단위로 반올림 */
const fromDate = (d: Date) => toHHMM(Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5);

export function TimePicker({ value, onChange }: { value: string; onChange: (hhmm: string) => void }) {
  return (
    <Host matchContents>
      <DatePicker
        selection={toDate(value)}
        displayedComponents={['hourAndMinute']}
        modifiers={[labelsHidden()]}
        onDateChange={(d) => onChange(fromDate(d))}
      />
    </Host>
  );
}
