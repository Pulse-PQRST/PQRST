// Android(·웹)용 컨트롤 — iOS는 NativeControls.ios.tsx를 Metro가 대신 고른다. 같은 이름·같은 props
//   12/17: iOS와 같은 UI로 — 하루 문제 개수는 같은 납작한 슬라이더(StepSlider), 시간은 누르면 펼쳐지는 시·분 휠(5분 단위)
import { useRef, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';

import { QUIZ_MAX, QUIZ_MIN, QUIZ_STEP } from '@/lib/prefs';

import { StepSlider } from './StepSlider';
import { T, useColors } from './ui';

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

/** "HH:MM" — 5분 단위로 맞춤 */
export function toHHMM(d: Date): string {
  const total = Math.round((d.getHours() * 60 + d.getMinutes()) / 5) * 5;
  const h = Math.floor(total / 60) % 24;
  return `${String(h).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

const ROW = 36;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const pad = (n: number) => String(n).padStart(2, '0');

/** 세로 휠 한 줄 — 가운데 칸이 고른 값 */
function Wheel({ values, value, onChange, label }: { values: number[]; value: number; onChange: (v: number) => void; label: string }) {
  const c = useColors();
  const ref = useRef<ScrollViewInstance>(null);
  const index = Math.max(0, values.indexOf(value));
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.min(values.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.y / ROW)));
    if (values[i] !== value) onChange(values[i]);
  };
  return (
    <View style={[styles.wheel, { borderColor: c.line }]} accessibilityLabel={label}>
      <View pointerEvents="none" style={[styles.wheelBand, { backgroundColor: c.fill }]} />
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        contentOffset={{ x: 0, y: index * ROW }}
        contentContainerStyle={{ paddingVertical: ROW }}
        onMomentumScrollEnd={settle}
        onScrollEndDrag={(e) => {
          // 손을 떼며 멈춘 경우 (관성 없음)
          if (!e.nativeEvent.velocity || Math.abs(e.nativeEvent.velocity.y) < 0.05) settle(e);
        }}
        nestedScrollEnabled
      >
        {values.map((v) => (
          <Pressable
            key={v}
            style={styles.wheelRow}
            onPress={() => {
              onChange(v);
              ref.current?.scrollTo({ y: values.indexOf(v) * ROW, animated: true });
            }}
          >
            <T v="item" style={{ color: v === value ? c.text : c.hint, fontVariant: ['tabular-nums'] }}>
              {pad(v)}
            </T>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** 시간 하나 — 시간 칩을 누르면 아래로 시·분 휠이 펼쳐짐 (iOS 시간 휠과 같은 동작) */
export function TimePicker({ value, onChange }: { value: string; onChange: (hhmm: string) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [h, m] = value.split(':').map(Number);
  return (
    <View style={{ alignItems: 'flex-end', gap: 8 }}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={`${value} 바꾸기`}
        accessibilityState={{ expanded: open }}
        style={[styles.chip, { backgroundColor: c.fill }]}
      >
        <T v="item" style={{ fontVariant: ['tabular-nums'] }}>
          {value}
        </T>
      </Pressable>
      {open && (
        <View style={styles.wheels}>
          <Wheel label="시" values={HOURS} value={h || 0} onChange={(x) => onChange(`${pad(x)}:${pad(m || 0)}`)} />
          <T v="item">:</T>
          <Wheel
            label="분"
            values={MINUTES}
            value={Math.round((m || 0) / 5) * 5 % 60}
            onChange={(x) => onChange(`${pad(h || 0)}:${pad(x)}`)}
          />
        </View>
      )}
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

const styles = StyleSheet.create({
  chip: { minHeight: 36, borderRadius: 8, paddingHorizontal: 12, justifyContent: 'center' },
  wheels: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wheel: { width: 64, height: ROW * 3, borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  wheelBand: { position: 'absolute', left: 0, right: 0, top: ROW, height: ROW },
  wheelRow: { height: ROW, alignItems: 'center', justifyContent: 'center' },
});
