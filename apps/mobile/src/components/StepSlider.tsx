// 칸 단위 슬라이더. iOS와 Android가 같은 납작한 모양을 쓴다
//   막대 + 칸마다 눈금 + 동그란 손잡이. 끌거나 막대를 누르면 가장 가까운 칸으로, 칸이 바뀔 때마다 가벼운 햅틱
//   값은 손을 뗄 때 한 번 onCommit (드래그 중 DB 쓰기 없음)
//   제스처는 gesture-handler v3(usePanGesture) — DragList와 같은 방식. 시트(Modal) 안에서도 잡히게 RootView로 감쌈
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { QUIZ_MAX, QUIZ_MIN, QUIZ_STEP } from '@/lib/prefs';
import { t } from '@/i18n';

import { T, useColors } from './ui';

const THUMB = 24;
const HIT = 44;

export function StepSlider({
  value,
  min,
  max,
  step,
  onCommit,
  label,
  valueText,
  minLabel,
  maxLabel,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  /** 저장하지 못했으면 false → 전 값으로 되돌린다 */
  onCommit: (v: number) => Promise<boolean> | void;
  /** 접근성 이름 (예: '하루 문제 개수') */
  label: string;
  /** 오른쪽에 보일 값 글자 (예: v => `${v}문제`) */
  valueText: (v: number) => string;
  minLabel?: string;
  maxLabel?: string;
}) {
  const c = useColors();
  const [live, setLive] = useState(value);
  // 저장된 값이 바뀌면(다른 화면·기기) 따라감 — effect 대신 렌더 중 맞춤
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setLive(value);
  }
  const [w, setW] = useState(0);
  const width = useSharedValue(0);
  const current = useSharedValue(value);
  /** 마지막으로 저장을 부탁한 값. 저장이 끝나기 전에 원래 값으로 되돌려도 다시 저장하게 value와 따로 둔다 */
  const asked = useRef(value);
  useEffect(() => {
    current.set(value);
    asked.current = value;
  }, [value, current]);

  const steps = Math.round((max - min) / step);

  const onLive = (v: number) => {
    setLive(v);
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
  };
  const onRelease = async (v: number) => {
    if (v === asked.current) return;
    asked.current = v;
    if ((await onCommit(v)) !== false) return;
    if (asked.current === v) asked.current = value;
    // 그사이 또 옮겼으면 그 값을 둔다
    setLive((now) => (now === v ? value : now));
    if (current.get() === v) current.set(value);
  };

  const toValue = (x: number) => {
    'worklet';
    const usable = Math.max(1, width.get() - THUMB);
    const raw = min + ((x - THUMB / 2) / usable) * (max - min);
    return Math.min(max, Math.max(min, min + Math.round((raw - min) / step) * step));
  };
  const follow = (x: number) => {
    'worklet';
    const v = toValue(x);
    if (v !== current.get()) {
      current.set(v);
      scheduleOnRN(onLive, v);
    }
  };
  // 옆으로 끌면 따라가고, 톡 누르면 누른 곳으로. 위아래로 움직이면 화면이 스크롤되게 놓아준다 (값이 바뀌지 않는다)
  const tap = useTapGesture({
    onActivate: (e) => {
      'worklet';
      follow(e.x);
      scheduleOnRN(onRelease, current.get());
    },
  });
  const pan = usePanGesture({
    activeOffsetX: [-5, 5],
    failOffsetY: [-10, 10],
    onActivate: (e) => {
      'worklet';
      follow(e.x);
    },
    onUpdate: (e) => {
      'worklet';
      follow(e.x);
    },
    onDeactivate: () => {
      'worklet';
      scheduleOnRN(onRelease, current.get());
    },
  });

  const gesture = useCompetingGestures(pan, tap);

  const stepBy = (d: number) => {
    const v = Math.min(max, Math.max(min, live + d * step));
    if (v === live) return;
    current.set(v);
    onLive(v);
    onRelease(v);
  };

  const ratio = (live - min) / (max - min || 1);
  const inner = Math.max(0, w - THUMB);

  return (
    <GestureHandlerRootView style={{ flex: 0, gap: 4, marginTop: 8 }}>
      <View style={styles.row}>
        <GestureDetector gesture={gesture}>
          <View
            style={styles.track}
            onLayout={(e) => {
              width.set(e.nativeEvent.layout.width);
              setW(e.nativeEvent.layout.width);
            }}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={label}
            accessibilityValue={{ min, max, now: live, text: valueText(live) }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => stepBy(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
          >
            <View pointerEvents="none" style={[styles.line, { backgroundColor: c.line, width: inner }]} />
            <View pointerEvents="none" style={[styles.line, { backgroundColor: c.inverse, width: ratio * inner }]} />
            {/* 칸 눈금 */}
            <View pointerEvents="none" style={[styles.ticks, { width: inner + 2 }]}>
              {Array.from({ length: steps + 1 }, (_, i) => (
                <View key={i} style={[styles.tick, { backgroundColor: min + i * step <= live ? c.inverse : c.line }]} />
              ))}
            </View>
            <View
              pointerEvents="none"
              style={[styles.thumb, { backgroundColor: c.bg, borderColor: c.inverse, left: ratio * inner }]}
            />
          </View>
        </GestureDetector>
        <T v="meta" style={{ minWidth: 52, textAlign: 'right', color: c.text }} accessibilityLiveRegion="polite">
          {valueText(live)}
        </T>
      </View>
      {(minLabel || maxLabel) && (
        // 값 글자가 길어도 양 끝 이름이 막대에 맞게
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: w }}>
          <T v="caption">{minLabel}</T>
          <T v="caption">{maxLabel}</T>
        </View>
      )}
    </GestureHandlerRootView>
  );
}

/** 하루 문제 개수 — 5~30, 5 단위 */
export function QuizSizeSlider({ value, onCommit }: { value: number; onCommit: (v: number) => Promise<boolean> | void }) {
  return (
    <StepSlider
      value={value}
      min={QUIZ_MIN}
      max={QUIZ_MAX}
      step={QUIZ_STEP}
      onCommit={onCommit}
      label={t.common.quizSize}
      valueText={(v) => t.common.questions(v)}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  track: { flex: 1, height: HIT, justifyContent: 'center' },
  line: { position: 'absolute', left: THUMB / 2, height: 4, borderRadius: 2 },
  ticks: {
    position: 'absolute',
    left: THUMB / 2 - 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    height: 12,
  },
  tick: { width: 2, height: 12, borderRadius: 1 },
  thumb: { position: 'absolute', width: THUMB, height: THUMB, borderRadius: THUMB / 2, borderWidth: 2 },
});
