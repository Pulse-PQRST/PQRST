// 시간 고르기 (Android) — 시간 칩을 누르면 아래로 시·분 휠이 펼쳐진다 (5분 단위). iOS 시간 휠과 같은 동작
//   iOS는 TimePicker.ios.tsx (SwiftUI DatePicker). 두 파일은 같은 이름·같은 props
import { useRef, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';

import { T, useColors } from './ui';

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
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [h, m] = value.split(':').map(Number);
  // 저장하지 못하면 휠을 새로 그려 전 시각으로 되돌린다
  const [version, setVersion] = useState(0);
  const pick = async (hhmm: string) => {
    if ((await onChange(hhmm)) === false) setVersion((v) => v + 1);
  };
  return (
    <View style={{ alignItems: 'flex-end', gap: 8 }}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${t.time.change(value)}`}
        accessibilityState={{ expanded: open }}
        style={[styles.chip, { backgroundColor: c.fill }]}
      >
        <T v="item" style={{ fontVariant: ['tabular-nums'] }}>
          {value}
        </T>
      </Pressable>
      {open && (
        <View key={version} style={styles.wheels}>
          <Wheel label={t.time.hour} values={HOURS} value={h || 0} onChange={(x) => pick(`${pad(x)}:${pad(m || 0)}`)} />
          <T v="item">:</T>
          <Wheel
            label={t.time.minute}
            values={MINUTES}
            value={Math.round((m || 0) / 5) * 5 % 60}
            onChange={(x) => pick(`${pad(h || 0)}:${pad(x)}`)}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 36, borderRadius: 8, paddingHorizontal: 12, justifyContent: 'center' },
  wheels: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wheel: { width: 64, height: ROW * 3, borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  wheelBand: { position: 'absolute', left: 0, right: 0, top: ROW, height: ROW },
  wheelRow: { height: ROW, alignItems: 'center', justifyContent: 'center' },
});
