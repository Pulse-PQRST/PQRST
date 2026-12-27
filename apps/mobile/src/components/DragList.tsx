// 끌어서 순서 바꾸는 목록 — 행 오른쪽 ≡ 핸들을 잡고 위아래로만 움직임 (좌우 움직임 없음)
//   gesture-handler v3(usePanGesture) + reanimated. 시트(Modal) 안에서도 제스처가 잡히게 GestureHandlerRootView로 감쌈
//   손을 떼면 한 번만 onMove(새 순서) — 끄는 동안 DB 쓰기 없음
import { type ReactNode, useLayoutEffect, useState } from 'react';
import { type AccessibilityActionEvent, Pressable, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { t } from '@/i18n';

import { Icon, useColors } from './ui';

const SHIFT_MS = 150;

/** 배열에서 하나를 옮긴 새 배열 */
function moveItem<T>(list: T[], from: number, to: number): T[] {
  const copy = [...list];
  const [x] = copy.splice(from, 1);
  copy.splice(Math.max(0, Math.min(copy.length, to)), 0, x);
  return copy;
}

export function DragList<T>({
  items,
  keyOf,
  renderItem,
  onMove,
  accessibilityLabelOf,
}: {
  items: T[];
  keyOf: (item: T) => string;
  /** 핸들 왼쪽에 들어갈 행 내용 (행마다 높이가 같아야 함) */
  renderItem: (item: T, index: number) => ReactNode;
  /** 새 순서. 저장하지 못했으면 false → 원래 순서로 되돌린다 */
  onMove: (next: T[]) => Promise<boolean>;
  accessibilityLabelOf: (item: T) => string;
}) {
  // 손을 뗀 순간 바로 새 순서로 그리려고 목록을 따로 들고 있음 (DB 저장을 기다리면 행이 제자리로 튀었다 옮겨감)
  const [order, setOrder] = useState(items);
  const [synced, setSynced] = useState(items);
  if (synced !== items) {
    setSynced(items);
    setOrder(items);
  }

  const activeFrom = useSharedValue(-1); // 끌고 있는 행의 원래 자리 (-1 = 없음)
  const dragY = useSharedValue(0);
  const rowH = useSharedValue(0);
  const count = order.length;

  // 새 순서가 그려진 뒤에 끌기 상태를 지움 — 순서와 위치가 한 프레임에 같이 바뀌어 깜빡임 없음
  useLayoutEffect(() => {
    activeFrom.set(-1);
    dragY.set(0);
  }, [order, activeFrom, dragY]);

  const commit = async (from: number, to: number) => {
    if (from === to) {
      activeFrom.set(-1);
      dragY.set(0);
      return;
    }
    const next = moveItem(order, from, to);
    setOrder(next);
    // 그사이 또 옮겼으면 그 순서를 둔다
    if (!(await onMove(next))) setOrder((now) => (now === next ? items : now));
  };

  return (
    // 기본 flex: 1이면 높이 없는 시트 안에서 0으로 접힐 수 있어 내용 높이로 고정
    <GestureHandlerRootView style={{ flex: 0 }}>
      {order.map((item, i) => (
        <DragRow
          key={keyOf(item)}
          index={i}
          count={count}
          activeFrom={activeFrom}
          dragY={dragY}
          rowH={rowH}
          onDrop={commit}
          label={accessibilityLabelOf(item)}
        >
          {renderItem(item, i)}
        </DragRow>
      ))}
    </GestureHandlerRootView>
  );
}

function DragRow({
  index,
  count,
  activeFrom,
  dragY,
  rowH,
  onDrop,
  label,
  children,
}: {
  index: number;
  count: number;
  activeFrom: SharedValue<number>;
  dragY: SharedValue<number>;
  rowH: SharedValue<number>;
  onDrop: (from: number, to: number) => void;
  label: string;
  children: ReactNode;
}) {
  const c = useColors();

  const pan = usePanGesture({
    minDistance: 0,
    onActivate: () => {
      'worklet';
      activeFrom.set(index);
      dragY.set(0);
    },
    onUpdate: (e) => {
      'worklet';
      // 세로 이동만 — translationX는 쓰지 않음. 목록 위·아래 끝 밖으로는 못 나감
      const h = rowH.get();
      dragY.set(Math.min((count - 1 - index) * h, Math.max(-index * h, e.translationY)));
    },
    onDeactivate: () => {
      'worklet';
      const h = rowH.get() || 1;
      const to = Math.min(count - 1, Math.max(0, Math.round((index * h + dragY.get()) / h)));
      dragY.set(
      withTiming((to - index) * h, { duration: SHIFT_MS }, () => {
        scheduleOnRN(onDrop, index, to);
      }),
    );
    },
  });

  const style = useAnimatedStyle(() => {
    const from = activeFrom.get();
    if (from < 0) return { transform: [{ translateY: 0 }], zIndex: 0 };
    if (from === index) return { transform: [{ translateY: dragY.get() }], zIndex: 10 };
    // 끌고 있는 행이 지나간 자리의 행은 한 칸 비켜줌
    const h = rowH.get() || 1;
    const target = Math.min(count - 1, Math.max(0, Math.round((from * h + dragY.get()) / h)));
    const shift = from < index && index <= target ? -h : target <= index && index < from ? h : 0;
    return { transform: [{ translateY: withTiming(shift, { duration: SHIFT_MS }) }], zIndex: 0 };
  });

  const activeStyle = useAnimatedStyle(() => ({
    backgroundColor: activeFrom.get() === index ? c.sheet : 'transparent',
    shadowOpacity: activeFrom.get() === index ? 0.12 : 0,
  }));

  // VoiceOver: 핸들에서 위아래로 쓸어 한 칸씩 옮김
  const onA11y = (e: AccessibilityActionEvent) => {
    if (e.nativeEvent.actionName === 'increment' && index < count - 1) onDrop(index, index + 1);
    if (e.nativeEvent.actionName === 'decrement' && index > 0) onDrop(index, index - 1);
  };

  return (
    <Animated.View
      onLayout={(e) => {
        rowH.set(e.nativeEvent.layout.height);
      }}
      style={[{ flexDirection: 'row', alignItems: 'center', shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }, style, activeStyle]}
    >
      <View style={{ flex: 1 }}>{children}</View>
      <GestureDetector gesture={pan}>
        {/* 빈 onPress: 핸들을 눌러도 아래 행(체크)이 눌리지 않게 터치를 여기서 받음.
            hitSlop은 두지 않음 — 왼쪽 체크박스의 터치를 가져감 */}
        <Pressable
          onPress={() => {}}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          accessibilityRole="adjustable"
          accessibilityLabel={t.common.reorder(label)}
          accessibilityValue={{ text: t.common.position(index + 1, count) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={onA11y}
        >
          <Icon name="grip" size={22} color={c.sub} />
        </Pressable>
      </GestureDetector>
    </Animated.View>
  );
}
