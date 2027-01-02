// 신고 손잡이 (테스트용) — 모든 화면의 오른쪽 가장자리에 붙은 검정 바탕, 노랑 느낌표. 누르면 그 자리에서 의견 창이 열린다
//   가리는 것이 있으면 위아래로 끌어 옮긴다. 쓰던 답은 그대로 남는다
import { usePathname } from 'expo-router';
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Keyboard, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';

import { t } from '@/i18n';
import { reportContext } from '@/lib/report-context';

import { FeedbackSheet } from './FeedbackSheet';

const WIDTH = 18;
const HEIGHT = 40;
/** 위아래로 보이는 것보다 넓게 눌리는 자리 */
const REACH = 16;
/** 왼쪽은 화면 여백(20) 안에서만. 넘으면 줄 오른쪽 끝의 체크박스를 눌러도 신고 창이 열린다 */
const REACH_LEFT = 20 - WIDTH;
/** 이만큼 움직이면 누른 것이 아니라 끈 것 */
const SLOP = 6;
// 앱 색과 상관없는 안전 표지 색. 테스트용이라 레몬색 규칙(palette.ts)의 대상이 아니다
const YELLOW = '#ffc400';
const BLACK = '#111111';

/** 모달이 다 올라오는 시간 */
const MODAL_MS = 700;

/**
 * iOS는 네이티브 모달(퀴즈·편집)이 루트를 덮어서 창 맨 위에 띄운다.
 *   나중에 뜬 모달은 그 위를 또 덮으므로 화면이 바뀔 때마다 새로 올린다. '이 창만 읽기'는 꺼야 화면 읽기가 앱을 읽는다
 */
function OnTop({ path, children }: { path: string; children: ReactNode }) {
  const [layer, setLayer] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const timer = setTimeout(() => setLayer((n) => n + 1), MODAL_MS);
    return () => clearTimeout(timer);
  }, [path]);
  if (Platform.OS !== 'ios') return children;
  return (
    <FullWindowOverlay key={layer} unstable_accessibilityContainerViewIsModal={false}>
      {children}
    </FullWindowOverlay>
  );
}

/** 화면 높이에서 차지하는 자리 (0~1). 온보딩 안내가 손잡이를 따라가게 밖에 둔다 */
let place = 0.5;
const watchers = new Set<() => void>();
const move = (y: number) => {
  place = y;
  watchers.forEach((f) => f());
};
const watch = (f: () => void) => {
  watchers.add(f);
  return () => {
    watchers.delete(f);
  };
};

/** 손잡이의 가운데가 이보다 위로 못 간다. 0이면 기본 한계만 있다 */
let highest = 0;
/** 이 화면에 있는 동안 손잡이를 center보다 위로 못 올리게 한다 (온보딩 안내의 그림 자리) */
export function useReportLimit(center: number) {
  useEffect(() => {
    highest = center;
    watchers.forEach((f) => f());
    return () => {
      highest = 0;
      watchers.forEach((f) => f());
    };
  }, [center]);
}

/** 손잡이를 누른 횟수. 온보딩의 마스코트들이 누를 때마다 쳐다본다 */
let touches = 0;
export const useReportTouches = () => useSyncExternalStore(watch, () => touches);

/** 올라온 키보드의 높이. 없으면 0 */
function useKeyboardHeight() {
  const [kb, setKb] = useState(() => (Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0));
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKb(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return kb;
}

/** 손잡이의 위쪽 끝과 가운데. 키보드가 올라오면 그 위로 비켰다가, 내려가면 제자리로 돌아온다 */
export function useReportPlace() {
  const at = useSyncExternalStore(watch, () => place);
  const limit = useSyncExternalStore(watch, () => highest);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardHeight();
  // Android의 키보드 높이에는 아래 내비게이션 막대가 빠져 있다
  const floor = kb ? height - kb - insets.bottom - 12 : height - insets.bottom - 60;
  const top = Math.min(floor - HEIGHT, Math.max(insets.top + 60, limit - HEIGHT / 2, at * height));
  return { top, center: top + HEIGHT / 2, width: WIDTH };
}

export function ReportTab() {
  const path = usePathname();
  const { height } = useWindowDimensions();
  const { top } = useReportPlace();
  const [open, setOpen] = useState(false);
  /** 연 순간의 화면과 문제 번호. 그리면서 읽으면 React Compiler가 path만 보고 옛 값을 다시 써서 번호가 빠진다 */
  const [report, setReport] = useState('');
  const [sent, setSent] = useState(false);
  const [pressed, setPressed] = useState(false);
  const drag = useRef({ y: 0, top: 0, moved: false });
  const openSheet = () => {
    setReport(reportContext(path));
    setOpen(true);
  };

  return (
    <>
      {!open && (
        <OnTop path={path}>
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <View
              accessible
              accessibilityRole="button"
              accessibilityLabel={t.settings.report.title}
              onAccessibilityTap={openSheet}
              onStartShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={(e) => {
                drag.current = { y: e.nativeEvent.pageY, top, moved: false };
                setPressed(true);
                touches += 1;
                watchers.forEach((f) => f());
              }}
              onResponderMove={(e) => {
                const dy = e.nativeEvent.pageY - drag.current.y;
                if (Math.abs(dy) > SLOP) drag.current.moved = true;
                if (drag.current.moved) move(Math.max(highest - HEIGHT / 2, drag.current.top + dy) / height);
              }}
              onResponderRelease={() => {
                setPressed(false);
                if (!drag.current.moved) openSheet();
              }}
              onResponderTerminate={() => setPressed(false)}
              style={[styles.reach, { top: top - REACH }]}
            >
              <View style={[styles.handle, pressed && styles.pressed]}>
                <Text allowFontScaling={false} style={styles.mark}>
                  {sent ? '✓' : '!'}
                </Text>
              </View>
            </View>
          </View>
        </OnTop>
      )}
      <FeedbackSheet
        visible={open}
        onClose={() => setOpen(false)}
        report={report}
        onSent={() => {
          setSent(true);
          setTimeout(() => setSent(false), 2000);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  reach: { position: 'absolute', right: 0, paddingVertical: REACH, paddingLeft: REACH_LEFT },
  handle: {
    width: WIDTH,
    height: HEIGHT,
    backgroundColor: BLACK,
    borderTopLeftRadius: 7,
    borderBottomLeftRadius: 7,
    borderWidth: 1.5,
    borderRightWidth: 0,
    borderColor: YELLOW,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { width: WIDTH + 6 },
  mark: { color: YELLOW, fontSize: 14, lineHeight: 18, fontWeight: '900', includeFontPadding: false },
});
