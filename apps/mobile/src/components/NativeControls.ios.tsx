// iOS 기본 컨트롤 (SwiftUI, @expo/ui) — plan.md §12-C #5·§12-D·§12-E 추천안 ①  · 웹·Android는 NativeControls.tsx (§11.1)
//   출제량 슬라이더(5~30, 5 단위) · 시간 고르기(5분 단위). 순서 바꾸기 목록은 DragList.tsx(끌기 핸들)로 옮김
//   @expo/ui는 이미 의존성(새 네이티브 모듈 없음). 화면은 이 파일의 컴포넌트만 쓰게 해서, 안 맞으면 여기만 바꾼다
//   (시뮬레이터 확인 전: 대안은 gesture-handler + reanimated 직접 구현 / @react-native-community/datetimepicker)
import { DatePicker, Host, Slider } from '@expo/ui/swift-ui';
import { labelsHidden } from '@expo/ui/swift-ui/modifiers';
import { useState } from 'react';
import { View } from 'react-native';

import { QUIZ_MAX, QUIZ_MIN, QUIZ_STEP } from '@/lib/prefs';

import { T, useColors } from './ui';

/** 출제량 — 칸(5 단위)마다 끊어지며 움직이는 iOS 기본 슬라이더. 값은 손을 뗄 때 한 번 저장 (드래그 중 DB 쓰기 없음) */
export function QuizSizeSlider({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const c = useColors();
  const [live, setLive] = useState(value);
  // 저장된 값이 바뀌면(다른 화면·기기) 따라감 — effect 대신 렌더 중 맞춤
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setLive(value);
  }
  const snap = (v: number) => Math.min(QUIZ_MAX, Math.max(QUIZ_MIN, Math.round(v / QUIZ_STEP) * QUIZ_STEP));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 }}>
      <Host matchContents={{ vertical: true }} style={{ flex: 1 }}>
        <Slider
          value={live}
          min={QUIZ_MIN}
          max={QUIZ_MAX}
          step={QUIZ_STEP}
          onValueChange={(v) => setLive(snap(v))}
          onEditingChanged={(editing) => {
            if (!editing) onCommit(snap(live));
          }}
        />
      </Host>
      <T v="meta" style={{ minWidth: 48, textAlign: 'right', color: c.text }} accessibilityLiveRegion="polite">
        {live}문제
      </T>
    </View>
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
