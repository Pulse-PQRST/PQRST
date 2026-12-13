// iOS 기본 컨트롤 (SwiftUI, @expo/ui) — plan.md §12-C #5·§12-D·§12-E 추천안 ①
//   출제량 슬라이더(5~30, 5 단위) · 시간 고르기(5분 단위) · 순서 바꾸기 목록(편집 모드 핸들 ≡ · 빼기 −)
//   @expo/ui는 이미 의존성(새 네이티브 모듈 없음). 화면은 이 파일의 컴포넌트만 쓰게 해서, 안 맞으면 여기만 바꾼다
//   (시뮬레이터 확인 전: 대안은 gesture-handler + reanimated 직접 구현 / @react-native-community/datetimepicker)
import { DatePicker, Host, List, Slider, Text } from '@expo/ui/swift-ui';
import { environment, labelsHidden, listStyle, scrollContentBackground, scrollDisabled } from '@expo/ui/swift-ui/modifiers';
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

const ROW_HEIGHT = 52;

/** 순서 바꾸기 목록 — 편집 모드라 왼쪽 − (빼기)·오른쪽 ≡ (끌기) 핸들이 항상 보임. 길게 누르기 없음 */
export function ReorderList<T>({
  items,
  keyOf,
  label,
  onMove,
  onRemove,
}: {
  items: T[];
  keyOf: (item: T) => string;
  label: (item: T) => string;
  onMove: (from: number, to: number) => void;
  /** 없으면 빼기 버튼 없음 (예: 1개만 남았을 때) */
  onRemove?: (index: number) => void;
}) {
  return (
    <Host style={{ height: items.length * ROW_HEIGHT + 8 }}>
      <List
        modifiers={[
          environment('editMode', 'active'),
          listStyle('plain'),
          scrollDisabled(true),
          scrollContentBackground('hidden'),
        ]}
      >
        <List.ForEach
          data={items}
          keyExtractor={(item) => keyOf(item)}
          recycling={false}
          onMove={(sources, destination) => {
            const from = sources[0];
            if (from === undefined) return;
            // SwiftUI onMove의 destination은 옮기기 전 기준 → 뒤로 옮기면 하나 줄여야 실제 자리
            onMove(from, destination > from ? destination - 1 : destination);
          }}
          onDelete={onRemove ? (indices) => indices[0] !== undefined && onRemove(indices[0]) : undefined}
        >
          {({ item }) => <Text>{label(item)}</Text>}
        </List.ForEach>
      </List>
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
