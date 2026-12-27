// 시간 고르기 (iOS) — SwiftUI DatePicker(@expo/ui). 누르면 iOS 시간 휠이 뜨고, 값은 5분 단위로 맞춰 돌려준다
//   Android는 TimePicker.tsx (직접 만든 시·분 휠). 두 파일은 같은 이름·같은 props
import { DatePicker, Host } from '@expo/ui/swift-ui';
import { labelsHidden } from '@expo/ui/swift-ui/modifiers';
import { useState } from 'react';
import { useWindowDimensions } from 'react-native';

import { toHHMM } from '@/lib/notify-plan';

function toDate(hhmm: string, seconds: number): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, seconds, 0);
  return d;
}

/** Date → "HH:MM", 5분 단위로 반올림 */
const fromDate = (d: Date) => toHHMM(Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5);

export function TimePicker({
  label,
  value,
  onChange,
}: {
  /** 화면 읽기에만 쓰는 이름. 시각이 둘이라 어느 쪽인지 알려 준다 */
  label: string;
  value: string;
  onChange: (hhmm: string) => Promise<boolean> | void;
}) {
  // SwiftUI 쪽은 selection이 바뀔 때만 따라온다. 반올림한 값이 전과 같거나 저장하지 못하면 고른 시각이 남으므로
  //   보이지 않는 초를 바꿔 되돌린다 (key로 새로 그리면 열려 있던 휠이 닫힌다)
  const [seconds, setSeconds] = useState(0);
  const { fontScale } = useWindowDimensions();
  const pick = async (hhmm: string) => {
    if (hhmm === value || (await onChange(hhmm)) === false) setSeconds((s) => (s + 1) % 60);
  };
  return (
    // 열어 둔 채 iOS 글씨 크기를 바꾸면 버튼 높이가 옛 크기로 남는다
    <Host key={fontScale} matchContents>
      <DatePicker
        title={label}
        selection={toDate(value, seconds)}
        displayedComponents={['hourAndMinute']}
        modifiers={[labelsHidden()]}
        onDateChange={(d) => pick(fromDate(d))}
      />
    </Host>
  );
}
