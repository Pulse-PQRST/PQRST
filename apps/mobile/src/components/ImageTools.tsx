// 스크린샷 보기·자르기. 검토 상세(5-2)에서 쓰고, iOS와 Android가 같게 동작한다
//   ZoomViewer: 전체 화면. 두 손가락으로 1~4배 확대, 확대한 채 끌기, 두 번 탭하면 확대/원래대로
//   CropScreen: 인식할 영역 다시 지정. 네 모서리를 끌어 영역을 정하고, 가운데를 끌면 영역이 옮겨진다
//   제스처는 gesture-handler v3 hooks + reanimated (DragList·StepSlider와 같은 방식). Modal 안이라 RootView로 감쌈
import { Image } from 'expo-image';
import { ImageManipulator, type ImageRef } from 'expo-image-manipulator';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import type { CropRect } from '@/lib/capture-client';

import { Text } from './Text';
import { Button, IconButton, OnBlack } from './ui';

const MAX_ZOOM = 4;
const DOUBLE_TAP_ZOOM = 2.5;

type Size = { w: number; h: number };

/** 확대한 사진을 옮길 수 있는 만큼으로 줄인다. 사진이 화면보다 작은 쪽은 가운데에 둔다 */
function limited(v: number, view: Size, img: Size, scale: number, side: 'w' | 'h'): number {
  'worklet';
  if (!view.w || !img.w || !img.h) return v;
  const shown = img[side] * Math.min(view.w / img.w, view.h / img.h) * scale;
  const max = Math.max(0, (shown - view[side]) / 2);
  return Math.min(max, Math.max(-max, v));
}

export function ZoomViewer({ uri, visible, onClose }: { uri: string; visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);
  const view = useSharedValue<Size>({ w: 0, h: 0 });
  const img = useSharedValue<Size>({ w: 0, h: 0 });

  const reset = () => {
    'worklet';
    scale.set(withTiming(1));
    savedScale.set(1);
    tx.set(withTiming(0));
    ty.set(withTiming(0));
    savedTx.set(0);
    savedTy.set(0);
  };

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      const s = Math.min(MAX_ZOOM, Math.max(1, savedScale.get() * e.scale));
      scale.set(s);
      tx.set(limited(tx.get(), view.get(), img.get(), s, 'w'));
      ty.set(limited(ty.get(), view.get(), img.get(), s, 'h'));
    },
    onDeactivate: () => {
      'worklet';
      if (scale.get() <= 1.01) reset();
      else {
        savedScale.set(scale.get());
        savedTx.set(tx.get());
        savedTy.set(ty.get());
      }
    },
  });
  const pan = usePanGesture({
    onUpdate: (e) => {
      'worklet';
      if (scale.get() <= 1) return;
      // 사진이 화면 밖으로 사라지지 않게
      tx.set(limited(savedTx.get() + e.translationX, view.get(), img.get(), scale.get(), 'w'));
      ty.set(limited(savedTy.get() + e.translationY, view.get(), img.get(), scale.get(), 'h'));
    },
    onDeactivate: () => {
      'worklet';
      savedTx.set(tx.get());
      savedTy.set(ty.get());
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onDeactivate: (e) => {
      'worklet';
      if (savedScale.get() > 1) reset();
      else {
        // 누른 곳이 그 자리에서 커지게. 긴 캡처는 가운데를 키우면 읽으려던 글이 화면 밖으로 나간다
        const v = view.get();
        const x = limited((v.w / 2 - e.x) * (DOUBLE_TAP_ZOOM - 1), v, img.get(), DOUBLE_TAP_ZOOM, 'w');
        const y = limited((v.h / 2 - e.y) * (DOUBLE_TAP_ZOOM - 1), v, img.get(), DOUBLE_TAP_ZOOM, 'h');
        scale.set(withTiming(DOUBLE_TAP_ZOOM));
        savedScale.set(DOUBLE_TAP_ZOOM);
        tx.set(withTiming(x));
        ty.set(withTiming(y));
        savedTx.set(x);
        savedTy.set(y);
      }
    },
  });
  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);
  // 닫으면 확대·이동을 처음으로 — 다시 열 때 전체가 보이게
  useEffect(() => {
    if (!visible) {
      scale.set(1);
      savedScale.set(1);
      tx.set(0);
      ty.set(0);
      savedTx.set(0);
      savedTy.set(0);
    }
  }, [visible, scale, savedScale, tx, ty, savedTx, savedTy]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }],
  }));

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} transparent>
      <GestureHandlerRootView style={styles.viewer}>
        <GestureDetector gesture={gesture}>
          <Animated.View
            style={[{ flex: 1 }, style]}
            accessibilityLabel={t.capture.image.zoomLabel}
            onLayout={(e) => view.set({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          >
            <Image
              source={{ uri }}
              style={{ flex: 1 }}
              contentFit="contain"
              onLoad={(e) => img.set({ w: e.source.width, h: e.source.height })}
            />
          </Animated.View>
        </GestureDetector>
        <View style={[styles.viewerClose, { top: insets.top + 8 }]}>
          <IconButton name="close" label={t.common.close} onPress={onClose} color="#ffffff" />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// 영역 다시 지정
// ---------------------------------------------------------------------------
const MIN_SIDE = 48;
const HANDLE = 32;

type Corner = 'tl' | 'tr' | 'bl' | 'br';

/** 띄우는 동안만 그린다 (닫을 때는 부른 쪽이 없앤다) */
export function CropScreen({
  uri,
  onClose,
  onConfirm,
  busy,
}: {
  uri: string;
  onClose: () => void;
  /** 원본 이미지 픽셀 기준 영역과, 이미 받아 둔 원본 */
  onConfirm: (crop: CropRect, image: ImageRef) => void;
  busy?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  // 원본 픽셀 크기 — 자르기(ImageManipulator.crop)와 같은 기준. expo-image onLoad 크기는 Android에서 줄인 크기일 수 있어서 안 씀
  const [img, setImg] = useState<{ w: number; h: number; ref: ImageRef } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    ImageManipulator.manipulate(uri)
      .renderAsync()
      .then((r) => alive && setImg({ w: r.width, h: r.height, ref: r }))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [uri]);
  // 화면에 그린 이미지 자리 (contain)
  const fit = box && img ? Math.min(box.w / img.w, box.h / img.h) : 0;
  const shown = box && img ? { x: (box.w - img.w * fit) / 2, y: (box.h - img.h * fit) / 2, w: img.w * fit, h: img.h * fit } : null;

  // 영역 (화면 좌표) — 처음엔 이미지 전체
  const x1 = useSharedValue(0);
  const y1 = useSharedValue(0);
  const x2 = useSharedValue(0);
  const y2 = useSharedValue(0);
  const bounds = useSharedValue({ x: 0, y: 0, w: 0, h: 0 });
  const [placedFor, setPlacedFor] = useState<string | null>(null);
  const key = shown ? `${uri}:${shown.w}x${shown.h}` : null;
  if (shown && key !== placedFor) {
    setPlacedFor(key);
    bounds.set(shown);
    x1.set(shown.x);
    y1.set(shown.y);
    x2.set(shown.x + shown.w);
    y2.set(shown.y + shown.h);
  }

  const rectStyle = useAnimatedStyle(() => ({
    left: x1.get(),
    top: y1.get(),
    width: x2.get() - x1.get(),
    height: y2.get() - y1.get(),
  }));

  const confirm = () => {
    if (!img || !shown || !fit) return;
    const left = Math.max(0, Math.round((x1.get() - shown.x) / fit));
    const top = Math.max(0, Math.round((y1.get() - shown.y) / fit));
    const width = Math.min(img.w - left, Math.round((x2.get() - x1.get()) / fit));
    const height = Math.min(img.h - top, Math.round((y2.get() - y1.get()) / fit));
    onConfirm({ originX: left, originY: top, width, height }, img.ref);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={[styles.crop, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={styles.cropBar}>
          <Text style={styles.cropTitle}>{t.capture.image.cropTitle}</Text>
          <Text lineBreakStrategyIOS="hangul-word" style={styles.cropHint}>
            {failed ? t.errors.loadFailed : t.capture.image.cropHint}
          </Text>
        </View>
        <View style={styles.cropArea} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
          />
          {shown && (
            <>
              <Outside x1={x1} y1={y1} x2={x2} y2={y2} bounds={bounds} />
              <MoveArea x1={x1} y1={y1} x2={x2} y2={y2} bounds={bounds} style={rectStyle} />
              {(['tl', 'tr', 'bl', 'br'] as Corner[]).map((c) => (
                <CornerHandle key={c} corner={c} x1={x1} y1={y1} x2={x2} y2={y2} bounds={bounds} />
              ))}
            </>
          )}
        </View>
        <View style={styles.cropFooter}>
          <OnBlack>
            <Button title={t.common.cancel} kind="secondary" style={{ flex: 1 }} onPress={onClose} disabled={busy} />
            <Button title={t.capture.image.recognize} style={{ flex: 1 }} onPress={confirm} loading={busy} disabled={!shown} />
          </OnBlack>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

type Edges = {
  x1: SharedValue<number>;
  y1: SharedValue<number>;
  x2: SharedValue<number>;
  y2: SharedValue<number>;
  bounds: SharedValue<{ x: number; y: number; w: number; h: number }>;
};

/** 사진 가장자리는 소수점 자리라 덮개와 반올림이 어긋나면 흰 줄이 남는다. 바깥은 검은 바탕이라 조금 넓게 덮어도 된다 */
function widened(b: { x: number; y: number; w: number; h: number }) {
  'worklet';
  return { x: b.x - 1, y: b.y - 1, w: b.w + 2, h: b.h + 2 };
}

/** 고르지 않은 바깥쪽을 어둡게 — 흰 사진에서도 어디를 골랐는지 보이게 */
function Outside({ x1, y1, x2, y2, bounds }: Edges) {
  const top = useAnimatedStyle(() => {
    const b = widened(bounds.get());
    return { left: b.x, top: b.y, width: b.w, height: Math.max(0, y1.get() - b.y) };
  });
  const bottom = useAnimatedStyle(() => {
    const b = widened(bounds.get());
    return { left: b.x, top: y2.get(), width: b.w, height: Math.max(0, b.y + b.h - y2.get()) };
  });
  const left = useAnimatedStyle(() => {
    const b = widened(bounds.get());
    return { left: b.x, top: y1.get(), width: Math.max(0, x1.get() - b.x), height: y2.get() - y1.get() };
  });
  const right = useAnimatedStyle(() => {
    const b = widened(bounds.get());
    return { left: x2.get(), top: y1.get(), width: Math.max(0, b.x + b.w - x2.get()), height: y2.get() - y1.get() };
  });
  return (
    <>
      <Animated.View pointerEvents="none" style={[styles.outside, top]} />
      <Animated.View pointerEvents="none" style={[styles.outside, bottom]} />
      <Animated.View pointerEvents="none" style={[styles.outside, left]} />
      <Animated.View pointerEvents="none" style={[styles.outside, right]} />
    </>
  );
}

/** 영역 안쪽 — 끌면 크기 그대로 옮김 */
function MoveArea({ x1, y1, x2, y2, bounds, style }: Edges & { style: ReturnType<typeof useAnimatedStyle> }) {
  const start = useSharedValue({ x1: 0, y1: 0, w: 0, h: 0 });
  const pan = usePanGesture({
    onActivate: () => {
      'worklet';
      start.set({ x1: x1.get(), y1: y1.get(), w: x2.get() - x1.get(), h: y2.get() - y1.get() });
    },
    onUpdate: (e) => {
      'worklet';
      const b = bounds.get();
      const s = start.get();
      const nx = Math.min(b.x + b.w - s.w, Math.max(b.x, s.x1 + e.translationX));
      const ny = Math.min(b.y + b.h - s.h, Math.max(b.y, s.y1 + e.translationY));
      x1.set(nx);
      y1.set(ny);
      x2.set(nx + s.w);
      y2.set(ny + s.h);
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.rect, style]} accessibilityLabel={t.capture.image.cropArea} />
    </GestureDetector>
  );
}

function CornerHandle({ corner, x1, y1, x2, y2, bounds }: Edges & { corner: Corner }) {
  const left = corner === 'tl' || corner === 'bl';
  const topSide = corner === 'tl' || corner === 'tr';
  const start = useSharedValue({ x: 0, y: 0 });
  const pan = usePanGesture({
    minDistance: 0,
    onActivate: () => {
      'worklet';
      start.set({ x: left ? x1.get() : x2.get(), y: topSide ? y1.get() : y2.get() });
    },
    onUpdate: (e) => {
      'worklet';
      const b = bounds.get();
      const s = start.get();
      // 띠처럼 얇은 사진은 최소 크기보다 작을 수 있다. 영역이 사진 밖으로 나가지 않게
      const minW = Math.min(MIN_SIDE, b.w);
      const minH = Math.min(MIN_SIDE, b.h);
      if (left) x1.set(Math.min(x2.get() - minW, Math.max(b.x, s.x + e.translationX)));
      else x2.set(Math.max(x1.get() + minW, Math.min(b.x + b.w, s.x + e.translationX)));
      if (topSide) y1.set(Math.min(y2.get() - minH, Math.max(b.y, s.y + e.translationY)));
      else y2.set(Math.max(y1.get() + minH, Math.min(b.y + b.h, s.y + e.translationY)));
    },
  });
  const style = useAnimatedStyle(() => ({
    left: (left ? x1.get() : x2.get()) - HANDLE / 2,
    top: (topSide ? y1.get() : y2.get()) - HANDLE / 2,
  }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.handle, style]} hitSlop={12}>
        <View style={styles.handleDot} />
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: '#000000' },
  // 흰 화면을 캡처한 사진 위에서도 보이게 어두운 바탕을 깐다
  viewerClose: { position: 'absolute', right: 12, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.6)' },
  crop: { flex: 1, backgroundColor: '#000000' },
  cropBar: { paddingHorizontal: 20, paddingVertical: 12, gap: 4 },
  cropTitle: { color: '#ffffff', fontSize: 17, fontWeight: '700' },
  cropHint: { color: '#bbbbbb', fontSize: 13 },
  cropFooter: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingTop: 12 },
  // 손잡이가 화면 끝에서 잘리지 않게 여백을 둔다
  cropArea: { flex: 1, marginHorizontal: 20, marginVertical: 12 },
  outside: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.6)' },
  rect: { position: 'absolute', borderWidth: 2, borderColor: '#ffffff' },
  handle: { position: 'absolute', width: HANDLE, height: HANDLE, alignItems: 'center', justifyContent: 'center' },
  handleDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#ffffff', borderWidth: 2, borderColor: '#000000' },
});
