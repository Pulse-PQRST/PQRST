// 웹·Android용 컨트롤 (plan.md §11.1·§11.2) — iOS는 NativeControls.ios.tsx(SwiftUI, @expo/ui)를 Metro가 대신 고른다.
//   @expo/ui SwiftUI 부품은 iOS에서만 돌아서, 같은 이름·같은 props로 기본 버튼 조합을 둔다 (iOS 코드는 그대로)
//   출제량: − 15문제 + (5 단위) · 시간: 시 −/+ · 분 −/+ (5분 단위)
import { useState } from 'react';
import { View } from 'react-native';

import { QUIZ_MAX, QUIZ_MIN, QUIZ_STEP } from '@/lib/prefs';

import { IconButton, T, useColors } from './ui';

/** 출제량 — 누를 때마다 5씩. 값은 누를 때 바로 저장 (iOS 슬라이더의 손 뗄 때 저장과 같은 횟수) */
export function QuizSizeSlider({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const c = useColors();
  const [live, setLive] = useState(value);
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setLive(value);
  }
  const step = (d: number) => {
    const v = Math.min(QUIZ_MAX, Math.max(QUIZ_MIN, live + d * QUIZ_STEP));
    if (v === live) return;
    setLive(v);
    onCommit(v);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
      <IconButton name="minus" label="하루 문제 개수 줄이기" onPress={() => step(-1)} disabled={live <= QUIZ_MIN} />
      <T v="item" style={{ minWidth: 64, textAlign: 'center', color: c.text }} accessibilityLiveRegion="polite">
        {live}문제
      </T>
      <IconButton name="plus" label="하루 문제 개수 늘리기" onPress={() => step(1)} disabled={live >= QUIZ_MAX} />
      <T v="caption" style={{ flex: 1, textAlign: 'right' }}>
        {QUIZ_MIN}~{QUIZ_MAX}
      </T>
    </View>
  );
}

/** "HH:MM" — 5분 단위로 맞춤 */
export function toHHMM(d: Date): string {
  const total = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5;
  const h = Math.floor(total / 60) % 24;
  return `${String(h).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** 분 단위 더하기, 하루를 넘으면 돌아감 */
export function addMinutes(hhmm: string, delta: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = ((((h || 0) * 60 + (m || 0) + delta) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** 시간 하나 — 시 −/+ · 분 −/+ (5분) */
export function TimePicker({ value, onChange }: { value: string; onChange: (hhmm: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <IconButton name="down" label={`${value}에서 1시간 빼기`} onPress={() => onChange(addMinutes(value, -60))} />
      <IconButton name="back" label={`${value}에서 5분 빼기`} onPress={() => onChange(addMinutes(value, -5))} />
      <T v="item" style={{ minWidth: 52, textAlign: 'center' }}>
        {value}
      </T>
      <IconButton name="right" label={`${value}에 5분 더하기`} onPress={() => onChange(addMinutes(value, 5))} />
      <IconButton name="up" label={`${value}에 1시간 더하기`} onPress={() => onChange(addMinutes(value, 60))} />
    </View>
  );
}

/** 배열에서 하나를 옮긴 새 배열 */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const copy = [...list];
  const [x] = copy.splice(from, 1);
  copy.splice(Math.max(0, Math.min(copy.length, to)), 0, x);
  return copy;
}
