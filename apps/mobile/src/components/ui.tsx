// Figma Wireframe Kit을 옮긴 공통 컴포넌트
//   먹색 + 상태색(정답·완료 = success, 오답·실패 = error)만. 형광은 문장 속 표현에만(Marked.tsx). 간격 단위 4, 화면 좌우 20
//   버튼 52 · 입력창 48 · 칩 32 · 리스트 행 68 · radius 4/8/12/999 · 카드 안쪽 16
import { useFocusEffect } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { type ComponentProps, createContext, type ReactNode, type Ref, type RefObject, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  useColorScheme,
  useWindowDimensions,
  View,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { a11yState, spoken } from '@/lib/a11y';
import { limitText } from '@/lib/text-limit';
import { useOffline } from '@/lib/use-connection';
import { useSettled } from '@/lib/use-settled';

import { type Colors, DARK, inSheet, LIGHT } from './palette';
import { Text } from './Text';
import { Wordmark } from './Wordmark';

export type { Colors };

// ---------------------------------------------------------------------------
// 색
// ---------------------------------------------------------------------------
const SheetCtx = createContext(false);
/** 기기 설정과 상관없이 늘 검은 화면(사진 자르기) 안에서는 다크 색을 쓴다 */
const OnBlackCtx = createContext(false);
export const OnBlack = ({ children }: { children: ReactNode }) => <OnBlackCtx.Provider value>{children}</OnBlackCtx.Provider>;
/** 시트 안이면 시트가 다 올라왔는지(true/false), 시트 밖이면 null — Input autoFocus를 시트가 다 올라온 뒤로 미룸 */
const SheetShownCtx = createContext<boolean | null>(null);
/** Field 안의 Input에 라벨을 넘긴다 */
const FieldLabelCtx = createContext<string | undefined>(undefined);

/** 시트·팝업 안에서는 바탕 = sheet, 카드 = fill2 (palette.ts inSheet) */
export function useColors(): Colors {
  const onBlack = useContext(OnBlackCtx);
  const dark = useColorScheme() === 'dark' || onBlack;
  const sheet = useContext(SheetCtx);
  const p = dark ? DARK : LIGHT;
  return sheet ? inSheet(p) : p;
}

// ---------------------------------------------------------------------------
// 글자
// ---------------------------------------------------------------------------
type Variant =
  | 'display' // 24 Bold — 온보딩·결과 제목
  | 'title' // 22 Bold
  | 'heading' // 18 Bold — 시트·팝업 제목
  | 'item' // 15 Bold — 리스트 제목, 버튼
  | 'body' // 15 Medium — 원문
  | 'text' // 14 Regular
  | 'sub' // 13 Regular 회색
  | 'label' // 13 Bold 회색 — 섹션 라벨
  | 'caption' // 12 Regular 회색
  | 'meta' // 12 Medium 회색
  | 'tiny'; // 11 Regular 연회색

const VARIANTS: Record<Variant, TextStyle & { tone: 'text' | 'sub' | 'hint' }> = {
  display: { fontSize: 24, fontWeight: '700', lineHeight: 30, tone: 'text' },
  title: { fontSize: 22, fontWeight: '700', lineHeight: 27, tone: 'text' },
  heading: { fontSize: 18, fontWeight: '700', lineHeight: 22, tone: 'text' },
  item: { fontSize: 15, fontWeight: '700', lineHeight: 19, tone: 'text' },
  body: { fontSize: 15, fontWeight: '500', lineHeight: 20, tone: 'text' },
  text: { fontSize: 14, fontWeight: '400', lineHeight: 19, tone: 'text' },
  sub: { fontSize: 13, fontWeight: '400', lineHeight: 17, tone: 'sub' },
  label: { fontSize: 13, fontWeight: '700', lineHeight: 16, tone: 'sub' },
  caption: { fontSize: 12, fontWeight: '400', lineHeight: 15, tone: 'sub' },
  meta: { fontSize: 12, fontWeight: '500', lineHeight: 15, tone: 'sub' },
  tiny: { fontSize: 11, fontWeight: '400', lineHeight: 14, tone: 'hint' },
};

// 큰 제목은 덜 키운다. 본문처럼 3배까지 키우면 제목이 첫 화면을 다 차지하고 단어 중간에서 끊긴다('공부하나/요?')
//   가장 큰 글씨에서도 본문(14 × 3.1 = 43)보다는 크게
const MAX_SCALE: Partial<Record<Variant, number>> = { display: 2, title: 2, heading: 2.5 };

// iOS는 한글을 글자 사이에서도 줄바꿈한다('있/어요'). hangul-word로 띄어쓰기에서만 바꾼다. RN에는 Android용 설정이 없다
export function T({ v = 'text', style, ...props }: TextProps & { v?: Variant }) {
  const c = useColors();
  const { tone, ...base } = VARIANTS[v];
  return <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={MAX_SCALE[v]} {...props} style={[base, { color: c[tone] }, style]} />;
}

// ---------------------------------------------------------------------------
// 아이콘 (Figma icon/chevron-left · close · chevron-down · chevron-up · image)
// ---------------------------------------------------------------------------
const ICONS = {
  back: 'chevron.left',
  close: 'xmark',
  down: 'chevron.down',
  up: 'chevron.up',
  right: 'chevron.right',
  forward: 'arrow.right',
  image: 'photo',
  check: 'checkmark',
  send: 'arrow.up',
  edit: 'pencil',
  plus: 'plus',
  minus: 'minus.circle',
  grip: 'line.3.horizontal',
} as const satisfies Record<string, SFSymbolName>;
export type IconName = keyof typeof ICONS;

// 웹·Android: expo-symbols가 같은 자리에 Material Symbols 글꼴을 그린다. iOS는 그대로 SF Symbol
type SFSymbolName = Extract<SymbolViewProps['name'], string>;
type MaterialName = NonNullable<Exclude<SymbolViewProps['name'], string>['android']>;
const MATERIAL: Partial<Record<SFSymbolName, MaterialName>> = {
  'chevron.left': 'chevron_left',
  xmark: 'close',
  'chevron.down': 'expand_more',
  'chevron.up': 'expand_less',
  'chevron.right': 'chevron_right',
  'arrow.right': 'arrow_forward',
  photo: 'image',
  checkmark: 'check',
  'arrow.up': 'arrow_upward',
  pencil: 'edit',
  plus: 'add',
  'minus.circle': 'remove_circle',
  'line.3.horizontal': 'drag_handle',
  // 빈 화면 (EmptyState)
  'books.vertical': 'menu_book',
  magnifyingglass: 'search',
  tray: 'inbox',
};
function symbolName(sf: SFSymbolName): SymbolViewProps['name'] {
  const md = MATERIAL[sf];
  return md ? { ios: sf, android: md, web: md } : sf;
}

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const { fontScale } = useWindowDimensions();
  const c = useColors();
  // Android 아이콘은 글꼴이라 기기 글자 크기를 따라 커져서 칸 밖으로 잘린다 → 배율만큼 줄여 늘 같은 크기로
  const scale = Platform.OS === 'android' ? fontScale : 1;
  // 그림의 영어 이름("go down")이 버튼 이름에 섞여 읽히지 않게 숨긴다. 뜻은 옆 글자나 버튼 이름이 전한다
  return (
    <SymbolView
      name={symbolName(ICONS[name])}
      size={(size * 0.8) / scale}
      tintColor={color ?? c.text}
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

/** 44×44 터치 영역 */
export function IconButton({
  name,
  onPress,
  label,
  color,
  disabled,
  flush,
}: {
  name: IconName;
  onPress?: () => void;
  label: string;
  color?: string;
  disabled?: boolean;
  /** 줄 오른쪽 끝에 놓을 때. 누르는 자리(44)의 여백만큼 밀어 그림을 본문 오른쪽 선에 맞춘다 */
  flush?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.iconButton, flush && styles.iconFlush, pressed && { opacity: 0.5 }]}
    >
      <Icon name={name} color={color} />
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// 화면 틀 — WF/TopBar(52) + 본문(좌우 20, 위 16) + 아래 버튼 영역
// ---------------------------------------------------------------------------
export type BarAction = { label: string; onPress: () => void; disabled?: boolean; bold?: boolean };

/** iOS 모달 카드의 위 여백 */
const CARD_TOP = 8;
/** 연결 끊김 띠의 위아래 여백 */
const BAND_PAD = 6;

export function TopBar({
  title,
  onBack,
  left,
  right,
  inModal = false,
  line = true,
}: {
  /** 글자가 아니면(로고) 가운데에 그대로 놓는다 */
  title?: ReactNode;
  /** presentation: 'modal' 화면. iOS에서는 카드가 상태바 아래에서 시작해 위 여백을 또 넣지 않는다 */
  inModal?: boolean;
  /** 아래의 가는 선. 바로 밑의 그림이 걸치는 화면에서만 끈다 */
  line?: boolean;
  onBack?: () => void;
  left?: BarAction;
  right?: BarAction | ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const rightNode =
    right && typeof right === 'object' && 'label' in (right as BarAction) ? (
      <BarText action={right as BarAction} />
    ) : (
      (right as ReactNode)
    );
  const card = inModal && Platform.OS === 'ios';
  return (
    <View style={{ paddingTop: card ? CARD_TOP : insets.top, backgroundColor: c.bg }}>
      <OfflineBand card={card} />
      <View style={[styles.topBar, { borderBottomColor: line ? c.divider : 'transparent' }]}>
        <View style={styles.topSide}>
          {onBack ? <IconButton name="back" label={t.common.back} onPress={onBack} /> : left ? <BarText action={left} /> : null}
        </View>
        {/* 제목이 없으면 자리만 둔다. 빈 글자를 그리면 VoiceOver가 빈 칸에 멈춘다 */}
        {title && typeof title !== 'string' ? (
          <View style={{ flex: 1, alignItems: 'center' }}>{title}</View>
        ) : title ? (
          <T v="item" style={styles.topTitle} numberOfLines={1} maxFontSizeMultiplier={1.5}>
            {title}
          </T>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        <View style={[styles.topSide, { alignItems: 'flex-end' }]}>{rightNode}</View>
      </View>
    </View>
  );
}

/** 연결이 끊긴 동안 화면 맨 위에 보이는 얇은 띠. TopBar와 홈 머리에 들어간다 (루트에 하나만 두면 iOS 네이티브 모달에 가려짐) */
//   card: 모달 카드 안. 카드 위 끝까지 채운다. 여백을 남기면 띠 위에 흰 조각이 보인다
export function OfflineBand({ card = false }: { card?: boolean }) {
  const c = useColors();
  if (!useOffline()) return null;
  return (
    <View
      style={[styles.offlineBand, { backgroundColor: c.inverse }, card && { marginTop: -CARD_TOP, paddingTop: CARD_TOP + BAND_PAD }]}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
    >
      <Text lineBreakStrategyIOS="hangul-word" style={[styles.offlineText, { color: c.inverseText }]}>
        {t.errors.offlineBand}
      </Text>
    </View>
  );
}

function BarText({ action }: { action: BarAction }) {
  const c = useColors();
  return (
    <Pressable
      onPress={action.onPress}
      disabled={action.disabled}
      hitSlop={8}
      accessibilityRole="button"
      style={styles.barText}
    >
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.5}
        style={{
          fontSize: 14,
          fontWeight: action.bold ? '700' : '500',
          color: action.disabled ? c.hint : action.bold ? c.text : c.sub,
        }}
      >
        {action.label}
      </Text>
    </Pressable>
  );
}

// iOS: 닫히는 중인 키보드도 다 닫힐 때까지는 isVisible()이 true다
let keyboardClosing = false;
if (Platform.OS === 'ios') {
  Keyboard.addListener('keyboardWillHide', () => (keyboardClosing = true));
  Keyboard.addListener('keyboardDidHide', () => (keyboardClosing = false));
  Keyboard.addListener('keyboardWillShow', () => (keyboardClosing = false));
}

/**
 * KeyboardAvoidingView는 그려진 뒤에 온 '키보드 열림' 신호만 안다. 키보드가 열린 채 화면이 바뀌면(퀴즈 '건너뛰기')
 * 신호가 다시 오지 않아 버튼이 가려진다 → 처음부터 열려 있었으면 다음 신호가 올 때까지 그만큼 직접 비운다
 */
function KeyboardPadding({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [opened] = useState(() => (Keyboard.isVisible() && !keyboardClosing ? Keyboard.metrics() : undefined));
  const [waiting, setWaiting] = useState(!!opened);
  const [covered, setCovered] = useState(0);
  useEffect(() => {
    if (!waiting) return;
    const done = () => setWaiting(false);
    const names =
      Platform.OS === 'ios' ? (['keyboardWillShow', 'keyboardWillHide'] as const) : (['keyboardDidShow', 'keyboardDidHide'] as const);
    const subs = names.map((n) => Keyboard.addListener(n, done));
    return () => subs.forEach((x) => x.remove());
  }, [waiting]);
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior="padding"
      enabled={enabled}
      onLayout={(e) => {
        const { y, height } = e.nativeEvent.layout;
        if (waiting && opened) setCovered(Math.max(y + height - opened.screenY, 0));
      }}
    >
      {children}
      {enabled && waiting && covered > 0 && <View style={{ height: covered }} />}
    </KeyboardAvoidingView>
  );
}

/** 입력칸 위에 있는 이름(Field)의 높이. 큰 글씨까지 넉넉하게 */
const LABEL_ROOM = 44;

const RevealCtx = createContext<(part: ViewInstance | null) => void>(() => {});
/** 본문의 한 부분이 새로 커졌을 때, 그 아래쪽이 탭 막대 뒤에 숨어 있으면 보이는 데까지 내린다 (Page 안에서) */
export const useReveal = () => useContext(RevealCtx);

/** 탭 화면이 아닌 곳은 footer가 홈 인디케이터 위로 올라간다 */
export function Page({
  top,
  children,
  footer,
  scroll = true,
  inTab = false,
  contentStyle,
  overlay,
  locked = false,
  showEnd = false,
  scroller,
}: {
  top?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  inTab?: boolean;
  contentStyle?: ViewStyle;
  overlay?: ReactNode;
  /** 저장하는 동안 본문을 바꾸지 못하게. 이미 보낸 것과 화면이 달라진다 */
  locked?: boolean;
  /** 본문 끝에 결과가 나왔을 때 그 끝까지 내린다. 손으로 움직이면 그만둔다 */
  showEnd?: boolean;
  /** 화면이 본문을 직접 움직일 때 (홈을 맨 위로) */
  scroller?: Ref<ScrollViewInstance | null>;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (locked) Keyboard.dismiss();
  }, [locked]);
  const bottom = inTab ? 16 : Math.max(insets.bottom, 8) + 8;
  const tabBar = useTabBarRoom();
  const [footerHeight, setFooterHeight] = useState(0);
  // 토스트가 탭 막대·하단 버튼 위에 뜨게
  useToastInset(
    inTab
      ? { base: tabBar, overKeyboard: 0 }
      : footer
        ? { base: footerHeight, overKeyboard: Math.max(footerHeight - bottom, 0) }
        : { base: 0, overKeyboard: 0 },
  );
  // 탭 화면: 탭 막대만큼의 아래 inset은 iOS가 넣는다(automatic) → 여기서 더 주면 끝에 빈 공간이 생김.
  //   react-native-screens는 '첫 자식 줄'의 ScrollView만 automatic으로 바꿔서 위에 top이 있으면 못 찾음 → 직접 켠다
  const scrollBottom = inTab ? 16 : bottom + 16;
  // iOS + footer: KeyboardAvoidingView가 본문을 이미 줄이므로 automaticallyAdjustKeyboardInsets까지 켜면 두 번 밀려 위쪽 글이 가려진다.
  //   대신 본문이 줄어든 뒤에 입력칸이 가려졌을 때만 그만큼 올린다
  // iOS + footer 없음: 처음 누를 때는 iOS가 올려 주지만, 여러 줄 칸이 쓰는 만큼 커지면 따라오지 않아 같은 방법으로 올린다
  const scrollRef = useRef<ScrollViewInstance>(null);
  useImperativeHandle<ScrollViewInstance | null, ScrollViewInstance | null>(scroller, () => scrollRef.current, []);
  const scrollY = useRef(0);
  const viewHeight = useRef(0);
  const contentHeight = useRef(0);
  const dragged = useRef(false);
  const ios = Platform.OS === 'ios';
  const fitToKeyboard = !!footer && ios;
  const keepInputVisible = useCallback((opened = false) => {
    const content = scrollRef.current?.getInnerViewRef();
    if (!content) return;
    TextInput.State.currentlyFocusedInput()?.measureLayout(content, (_x, y, _w, h) => {
      // 본문이 줄지 않는 화면은 화면 끝까지 닿아 있어서 키보드 높이만큼 가려진다
      const covered = !fitToKeyboard && Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0;
      const visible = viewHeight.current - covered;
      const hidden = y + h + 24 - (scrollY.current + visible);
      if (hidden > 0) scrollRef.current?.scrollTo({ y: scrollY.current + hidden });
      // iOS의 암호 제안 판은 키보드보다 높다. 그만큼 올라간 채로 판을 닫으면 칸의 이름이 위로 숨어 있다 → 이름까지 보이게 내린다
      else if (opened && y - LABEL_ROOM < scrollY.current && LABEL_ROOM + h + 24 <= visible)
        scrollRef.current?.scrollTo({ y: Math.max(0, y - LABEL_ROOM) });
    });
  }, [fitToKeyboard]);
  const reveal = useCallback(
    (part: ViewInstance | null) => {
      const content = scrollRef.current?.getInnerViewRef();
      if (!content) return;
      part?.measureLayout(content, (_x, y, _w, h) => {
        const covered = Math.max(inTab ? tabBar : 0, !fitToKeyboard && Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0);
        const hidden = y + h + 16 - (scrollY.current + viewHeight.current - covered);
        if (hidden > 0) scrollRef.current?.scrollTo({ y: scrollY.current + hidden });
      });
    },
    [fitToKeyboard, inTab, tabBar],
  );
  // 본문은 키보드와 함께 서서히 줄고, 다 줄기 전에는 iOS가 예전 크기로 끝을 재서 내려가지 않는다 → 다 올라온 뒤 한 번 더
  useEffect(() => {
    if (!ios) return;
    const sub = Keyboard.addListener('keyboardDidShow', () => requestAnimationFrame(() => keepInputVisible(true)));
    return () => sub.remove();
  }, [ios, keepInputVisible]);
  // 결과가 붙거나 키보드가 내려가 높이가 바뀔 때마다 다시 맞춘다
  const settle = () => {
    if (!showEnd) {
      if (ios) keepInputVisible();
    } else if (!dragged.current && contentHeight.current > viewHeight.current) {
      scrollRef.current?.scrollTo({ y: contentHeight.current - viewHeight.current });
    }
  };
  const body = scroll ? (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1 }}
      onLayout={(e) => {
        viewHeight.current = e.nativeEvent.layout.height;
        settle();
      }}
      // 여러 줄 입력칸은 쓰는 만큼 커진다. 커서가 있는 끝줄이 버튼 뒤로 숨지 않게
      onContentSizeChange={(_w, h) => {
        contentHeight.current = h;
        requestAnimationFrame(settle);
      }}
      onScrollBeginDrag={() => (dragged.current = showEnd)}
      onScroll={ios || inTab ? (e) => (scrollY.current = e.nativeEvent.contentOffset.y) : undefined}
      scrollEventThrottle={16}
      contentInsetAdjustmentBehavior={inTab ? 'automatic' : undefined}
      contentContainerStyle={[styles.content, !footer && { paddingBottom: scrollBottom }, contentStyle]}
      keyboardShouldPersistTaps="handled"
      // 탭 화면은 키보드가 탭 막대를 가린다. 저장 목록처럼 화면을 끌면 내린다
      keyboardDismissMode={inTab ? 'on-drag' : 'none'}
      automaticallyAdjustKeyboardInsets={!fitToKeyboard}
    >
      <RevealCtx.Provider value={reveal}>{children}</RevealCtx.Provider>
    </ScrollView>
  ) : (
    <View style={[styles.content, { flex: 1 }, contentStyle]}>{children}</View>
  );
  // 키보드: iOS는 footer가 있을 때만 KeyboardAvoidingView (본문만 있으면 ScrollView automaticallyAdjustKeyboardInsets, iOS 전용)
  //   Android는 edge-to-edge(Android 15부터 강제)라 adjustResize로 창이 줄지 않아서 늘 KeyboardAvoidingView로 줄인다.
  //   padding은 키보드에 실제로 가려진 만큼만 넣으므로 창이 이미 줄었으면 0 (두 번 밀리지 않음)
  const avoidKeyboard = !!footer || Platform.OS === 'android';
  const inner = (
    <>
      <View style={{ flex: 1 }} pointerEvents={locked ? 'none' : 'auto'}>
        {body}
      </View>
      {footer ? (
        <View
          style={[styles.footer, { paddingBottom: bottom }]}
          onLayout={(e) => setFooterHeight(Math.round(e.nativeEvent.layout.height))}
        >
          {footer}
        </View>
      ) : null}
    </>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {top}
      {/* 쓰지 않을 때도 감싼다. 아래 버튼이 생길 때 감싸기 시작하면 본문을 새로 그려 스크롤이 맨 위로 간다 */}
      <KeyboardPadding enabled={avoidKeyboard}>{inner}</KeyboardPadding>
      {overlay}
    </View>
  );
}

// ---------------------------------------------------------------------------
// 버튼 — 높이 52 · radius 12 · 15 Bold (Primary 채움 / Secondary 테두리 / Ghost 회색 채움)
// ---------------------------------------------------------------------------
export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  settle,
  style,
  label,
}: {
  title: string;
  onPress: () => void;
  /** danger — 되돌릴 수 없는 일 (계정 삭제). 바탕 없이 빨간 글자 */
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  /** 다른 버튼이 있던 자리에 나타나는 버튼. 나온 직후의 누름을 무시한다 */
  settle?: boolean;
  style?: ViewStyle;
  /** 화면 읽기가 읽을 이름. 제목에 ● 같은 기호가 있거나, 같은 제목의 버튼이 여럿일 때만 */
  label?: string;
}) {
  const c = useColors();
  const settled = useSettled();
  // 비활성 primary는 회색 바탕 + hint 글자 (반전 글자는 다크에서 거의 안 보임)
  const bg = kind === 'primary' ? (disabled ? c.disabledBg : c.primary) : kind === 'ghost' ? c.fill : 'transparent';
  const fg = kind === 'primary' ? (disabled ? c.hint : c.onPrimary) : disabled ? c.hint : kind === 'danger' ? c.error : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      // 기다리는 동안에는 제목 대신 도는 표시만 있어서 이름을 따로 준다
      accessibilityLabel={label ?? (loading ? title : undefined)}
      {...a11yState({ disabled: !!disabled, busy: !!loading })}
      disabled={disabled || loading}
      onPress={() => (!settle || settled()) && onPress()}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg },
        kind === 'secondary' && { borderWidth: 1, borderColor: c.line },
        pressed && { opacity: 0.7 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        // 글자를 크게 쓰는 기기에서는 두 줄까지. 좁은 버튼에서 단어 중간이 끊기지 않게 배율을 막는다
        <Text lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.5} style={[styles.buttonText, { color: fg }]} numberOfLines={2}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/** '+ 후보에 없으면 직접 입력' · '+ 뜻 추가' — 테두리 행, 왼쪽 정렬, 높이 48 */
export function AddRow({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.addRow, { borderColor: c.line }, pressed && { opacity: 0.6 }]}
    >
      <Text style={{ fontSize: 15, fontWeight: '500', color: c.sub }}>{label}</Text>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// 선택 표시 — 체크(■/□), 라디오(●/○)
// ---------------------------------------------------------------------------
export function Checkbox({ checked }: { checked: boolean }) {
  const c = useColors();
  return (
    <View
      style={[styles.checkbox, { borderColor: c.text }, checked && { backgroundColor: c.inverse }]}
      accessibilityElementsHidden
    >
      {checked && <Icon name="check" size={14} color={c.inverseText} />}
    </View>
  );
}

export function Radio({ selected }: { selected: boolean }) {
  const c = useColors();
  return (
    <View style={[styles.radio, { borderColor: selected ? c.text : c.line }]} accessibilityElementsHidden>
      {selected && <View style={[styles.radioDot, { backgroundColor: c.text }]} />}
    </View>
  );
}

/** 켜고 끄기. 체크박스·칩과 같은 납작한 모양으로 직접 그린다 (iOS 기본 스위치의 Liquid Glass 대신). 두 플랫폼 같음 */
export function Toggle({
  value,
  onChange,
  label,
  small = false,
}: {
  value: boolean;
  /** 저장하지 못했으면 false → 전 값으로 되돌린다 */
  onChange: (v: boolean) => Promise<boolean> | void;
  label?: string;
  /** 문제 화면처럼 보조로 두는 곳 — 32×18 */
  small?: boolean;
}) {
  const c = useColors();
  // 저장이 끝나기를 기다리지 않고 바로 움직인다. 느린 연결에서 안 눌린 것처럼 보이지 않게 (StepSlider와 같음)
  const [on, setOn] = useState(value);
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setOn(value);
  }
  const press = async () => {
    const next = !on;
    setOn(next);
    if ((await onChange(next)) !== false) return;
    // 그사이 또 눌렀으면 그 값을 둔다
    setOn((now) => (now === next ? value : now));
  };
  const [anim] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    Animated.timing(anim, { toValue: on ? 1 : 0, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [on, anim]);
  const x = anim.interpolate({ inputRange: [0, 1], outputRange: [0, small ? 14 : TOGGLE_W - TOGGLE_KNOB - 6] });
  return (
    <Pressable
      onPress={press}
      hitSlop={small ? 14 : 8}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      style={[styles.toggle, small && styles.toggleSmall, { backgroundColor: on ? c.inverse : c.line }]}
    >
      <Animated.View style={[styles.toggleKnob, small && styles.toggleKnobSmall, { backgroundColor: c.bg, transform: [{ translateX: x }] }]} />
    </Pressable>
  );
}
const TOGGLE_W = 48;
const TOGGLE_KNOB = 22;

// ---------------------------------------------------------------------------
// 목록 · 카드 · 칩
// ---------------------------------------------------------------------------
/** WF/ListItem — 행 68, 제목 15 Bold, 보조 12, 오른쪽 메타 12 Medium, 행 사이는 구분선 */
export function ListItem({
  title,
  sub,
  subLines = 2,
  meta,
  right,
  onPress,
  divider = true,
  selected,
}: {
  title: string;
  sub?: string | null;
  /** sub를 자르는 줄 수. 잘리면 안 되는 글이면 0 */
  subLines?: number;
  meta?: string | null;
  right?: ReactNode;
  onPress?: () => void;
  divider?: boolean;
  selected?: boolean;
}) {
  const c = useColors();
  // 글씨를 키우면 한 줄에 몇 글자 안 들어가 난이도 설명이나 긴 표현이 '…'로 잘린다
  const large = useWindowDimensions().fontScale > 1.3;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessible={!!onPress || selected !== undefined} // 누를 수 없는 줄이 하나로 묶이면 VoiceOver가 right의 스위치·버튼을 못 누른다
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={selected === undefined ? undefined : { selected }}
      style={({ pressed }) => [
        styles.listItem,
        divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
        pressed && onPress && { opacity: 0.6 },
      ]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <T v="item" numberOfLines={large ? 3 : 1}>
          {title}
        </T>
        {sub ? (
          <T v="caption" numberOfLines={large ? subLines && 4 : subLines}>
            {sub}
          </T>
        ) : null}
      </View>
      {meta ? <T v="meta">{meta}</T> : null}
      {right}
    </Pressable>
  );
}

export function Card({
  children,
  style,
  tone = 'outline',
  onPress,
  selected,
}: {
  children: ReactNode;
  style?: ViewStyle;
  tone?: 'outline' | 'fill' | 'strong';
  onPress?: () => void;
  /** 여럿 중 하나를 고르는 카드 — 화면 읽기가 고른 것을 알게 */
  selected?: boolean;
}) {
  const c = useColors();
  const look: ViewStyle =
    tone === 'fill'
      ? { backgroundColor: c.fill }
      : { borderWidth: 1, borderColor: tone === 'strong' ? c.text : c.line, backgroundColor: c.bg };
  if (onPress)
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={selected === undefined ? undefined : { selected }}
        // 눌림은 투명도 대신 바탕색으로 — 카드가 항상 불투명해야 Swipeable 뒤의 '삭제' 버튼이 비치지 않음.
        //   style의 backgroundColor보다 뒤에 둬서 눌림 색이 이김
        style={({ pressed }) => [
          styles.card,
          look,
          style,
          pressed && { backgroundColor: tone === 'fill' ? c.fillPressed : c.fill },
        ]}
      >
        {children}
      </Pressable>
    );
  return <View style={[styles.card, look, style]}>{children}</View>;
}

/** WF/Chip — 높이 32 pill. selected면 검정 채움. tone add는 '+ 태그'처럼 더하는 자리라 옅게 */
export function Chip({
  label,
  selected,
  onPress,
  tone = 'default',
  right,
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: 'default' | 'error' | 'add';
  right?: ReactNode;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const border = tone === 'error' ? c.error : tone === 'add' ? c.line : selected ? c.inverse : c.hint;
  const color = tone === 'error' ? c.error : tone === 'add' ? c.sub : selected ? c.inverseText : c.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={selected === undefined ? undefined : { selected }}
      accessibilityLabel={accessibilityLabel}
      style={[styles.chip, { borderColor: border, backgroundColor: selected ? c.inverse : c.bg }]}
    >
      <Text style={{ fontSize: 13, lineHeight: 18, fontWeight: '500', color }}>{label}</Text>
      {right}
    </Pressable>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    // 글씨가 커서 한 줄에 안 들어가면 오른쪽 것을 아래로 내린다. 이름이 한 글자씩 세로로 늘어서지 않게
    <View style={[styles.sectionLabel, { flexWrap: 'wrap' }]}>
      <T v="label" style={{ flexGrow: 1, maxWidth: '100%' }}>
        {children}
      </T>
      {right}
    </View>
  );
}

/** 입력창 — 높이 48, 좌우 16, radius 12 */
export function Input({
  right,
  style,
  containerStyle,
  inputRef,
  nextRef,
  ...props
}: TextInputProps & {
  right?: ReactNode;
  containerStyle?: ViewStyle;
  /** 이 칸. 앞 칸의 nextRef에 넘긴다 */
  inputRef?: RefObject<TextInputInstance | null>;
  /** 다음 칸. 키보드의 '다음'을 누르면 키보드를 닫지 않고 그리로 간다 */
  nextRef?: RefObject<TextInputInstance | null>;
}) {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  const editable = props.editable !== false;
  const fieldLabel = useContext(FieldLabelCtx);
  // 시트 안의 autoFocus는 시트가 다 올라온 뒤(Modal onShow)로 미룸 — 올라오는 도중에 키보드가 뜨면 두 애니메이션이 제각각 겹침
  const sheetShown = useContext(SheetShownCtx);
  const deferFocus = !!props.autoFocus && sheetShown !== null;
  const ownRef = useRef<TextInputInstance>(null);
  const ref = inputRef ?? ownRef;
  // 여러 줄 칸은 열어 둔 채 iOS 글씨 크기나 다크 모드를 바꾸면 적힌 글이 옛 크기·옛 색으로 남는다 (검은 바탕에 검은 글씨)
  //   → 바뀔 때마다 칸을 새로 만든다
  const redraw = props.multiline ? `${fontScale} ${c.text}` : undefined;
  // iOS의 maxLength는 자모를 합치기 전에 막아서, 마지막 글자를 치면 'ㄱ'에서 멈춘다 → 한 글자 더 받아 합쳐진 뒤 넘친 것만 되돌린다
  const { value = '', maxLength: max, onChangeText } = props;
  const limited =
    Platform.OS === 'ios' && max ? { maxLength: max + 1, onChangeText: (v: string) => onChangeText?.(limitText(value, v, max)) } : undefined;
  useEffect(() => {
    if (deferFocus && sheetShown) ref.current?.focus();
  }, [deferFocus, sheetShown, ref, redraw]);
  return (
    <View
      style={[
        styles.input,
        { borderColor: c.line, backgroundColor: editable ? c.bg : c.fill },
        right ? { paddingRight: 4 } : undefined, // 버튼은 스스로 여백이 있다
        // 입력 칸이 상자를 다 채워야 아래쪽 빈 곳을 눌러도 커서가 잡힌다
        props.multiline && { alignItems: 'stretch', minHeight: 96 },
        containerStyle,
      ]}
    >
      <TextInput
        key={redraw}
        ref={ref}
        // 한 줄 칸에 쓰면 넘치는 글이 '…' 없이 낱말째 사라진다
        lineBreakStrategyIOS={props.multiline ? 'hangul-word' : undefined}
        // 글자를 적으면 placeholder가 사라져 어떤 칸인지 알 수 없다. 비어 있을 때는 iOS가 placeholder를 읽으므로 두 번 읽지 않게 뺀다
        accessibilityLabel={fieldLabel ?? (props.value ? props.placeholder : undefined)}
        placeholderTextColor={c.hint}
        {...(nextRef && { returnKeyType: 'next', submitBehavior: 'submit', onSubmitEditing: () => nextRef.current?.focus() })}
        {...props}
        {...limited}
        autoFocus={deferFocus ? false : props.autoFocus}
        style={[
          { flex: 1, fontSize: 14, color: editable ? c.text : c.hint, paddingVertical: 12 },
          props.multiline && { textAlignVertical: 'top' },
          style,
        ]}
      />
      {right}
    </View>
  );
}

/** 고칠 수 없는 칸. 입력창과 같은 모양의 글자 상자다. 다 보이게 높이가 글에 맞춰 늘어난다 */
//   입력칸(editable={false})으로 두면 iOS가 일본어 문장의 높이를 실제보다 낮게 재서 마지막 줄이 통째로 안 보인다
export function ReadOnly({ value }: { value: string }) {
  const c = useColors();
  const label = useContext(FieldLabelCtx);
  return (
    <View
      style={[styles.input, { borderColor: c.line, backgroundColor: c.fill, paddingVertical: 12 }]}
      accessible
      accessibilityLabel={spoken([label, value])}
    >
      <T style={{ flex: 1, fontSize: 14, color: c.hint }}>{value}</T>
    </View>
  );
}

/** 라벨(12 Bold 회색) + 입력 — 9-4 편집. 안에 있는 Input은 이 라벨을 VoiceOver 이름으로 쓴다 */
export function Field({
  label,
  locked,
  children,
}: {
  label: string;
  locked?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.sectionLabel}>
        <T v="caption" style={{ fontWeight: '700', flex: 1 }}>
          {label}
        </T>
        {locked && (
          <T v="tiny" style={{ fontWeight: '500' }}>
            {t.common.readOnly}
          </T>
        )}
      </View>
      <FieldLabelCtx value={label}>{children}</FieldLabelCtx>
    </View>
  );
}

/** 아코디언 머리 — 52, 테두리, 오른쪽 44×44 펼치기 */
export function AccordionHeader({
  title,
  open,
  onToggle,
  leading,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  leading?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      {...a11yState({ expanded: open })}
      style={styles.accordionHeader}
    >
      {leading}
      {/* 줄 수를 막지 않는다. 큰 글씨에서 저장 안내 제목이 '텍스트: 선택 →…'로 잘렸다 */}
      <T v="item" style={{ flex: 1, paddingVertical: 8 }}>
        {title}
      </T>
      <View style={[styles.iconButton, styles.iconFlush]}>
        <Icon name={open ? 'up' : 'down'} />
      </View>
    </Pressable>
  );
}

export function ProgressBar({ value }: { value: number }) {
  const c = useColors();
  return (
    <View style={[styles.progress, { backgroundColor: c.divider }]}>
      <View
        style={[styles.progressFill, { backgroundColor: c.inverse, width: `${Math.round(Math.min(1, value) * 100)}%` }]}
      />
    </View>
  );
}

/** 로고 글자. 홈과 가입·온보딩 왼쪽 위(22), 공유 화면 제목(18) */
export function Logo({ size = 22, ...mark }: { size?: number } & Pick<ComponentProps<typeof Wordmark>, 'markColor' | 'markRef'>) {
  const c = useColors();
  const { fontScale } = useWindowDimensions();
  return <Wordmark size={size * Math.min(fontScale, 1.5)} color={c.text} {...mark} />;
}

// ---------------------------------------------------------------------------
// 오버레이 — 시트(아래에서), 팝업(가운데, 340), 토스트
// ---------------------------------------------------------------------------
export function Sheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const bottom = useBottomInset();
  const [shown, setShown] = useState(false);
  if (!visible && shown) setShown(false);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onShow={() => setShown(true)}>
      {/* Android도 padding — edge-to-edge라 Modal 창이 키보드만큼 줄지 않는다 (Page 주석) */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {/* VoiceOver에는 숨긴다 — 이름 없는 화면 전체 요소로 먼저 잡혔다. 닫기는 X로 */}
        <Pressable accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: c.dim }]} onPress={onClose} />
        {/* 위쪽 빈 자리 — 내용이 길어도 상태 막대 아래에서 멈추고, 넘치는 만큼은 시트 안에서 스크롤 */}
        <View style={{ flexGrow: 1, minHeight: insets.top + 12 }} pointerEvents="none" />
        <View style={[styles.sheet, { backgroundColor: c.sheet, paddingBottom: Math.max(bottom, 12) + 8 }]}>
          {/* 시트 아래를 같은 색으로 채움 — iOS 키보드 위 모서리가 둥글어서 그 틈으로 뒤 화면이 비침. 키보드가 없을 땐 화면 밖 */}
          <View pointerEvents="none" style={[styles.sheetUnder, { backgroundColor: c.sheet }]} />
          {/* 손잡이(grabber) 없음 — 끌어서 닫히지 않으므로. 닫기는 X 또는 바깥 탭 */}
          <SheetCtx.Provider value>
            <SheetShownCtx.Provider value={shown}>
              <View style={styles.sheetHead}>
                <T v="heading" style={{ flex: 1 }}>
                  {title}
                </T>
                <IconButton name="close" label={t.common.close} onPress={onClose} />
              </View>
              <ScrollView
                style={styles.sheetScroll}
                contentContainerStyle={styles.sheetBody}
                alwaysBounceVertical={false}
                keyboardShouldPersistTaps="handled"
              >
                {children}
              </ScrollView>
            </SheetShownCtx.Provider>
          </SheetCtx.Provider>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** onClose — Android 뒤로 버튼 */
export function Dialog({ visible, onClose, children }: { visible: boolean; onClose?: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <DialogBox>{children}</DialogBox>
    </Modal>
  );
}

/** 팝업의 어두운 바탕 + 가운데 상자. 글자를 아주 크게 쓰면 화면보다 길어질 수 있어 그때는 스크롤된다 */
export function DialogBox({ children }: { children: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const bottom = useBottomInset();
  return (
    <View style={[styles.dialogDim, { backgroundColor: c.dim, paddingTop: insets.top + 20, paddingBottom: bottom + 20 }]}>
      <View style={[styles.dialog, { backgroundColor: c.sheet }]}>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={styles.dialogBody} bounces={false} keyboardShouldPersistTaps="handled">
          <SheetCtx.Provider value>{children}</SheetCtx.Provider>
        </ScrollView>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// 토스트 — 화면 아래쪽, 가리는 것(탭 막대·하단 버튼·키보드) 바로 위에서 올라오고 2.2초 뒤 내려감
//   루트(app/_layout.tsx)의 ToastProvider 하나가 띄우고, 화면에서는 useToast().show('보냈어요') / show('…', 'error').
//   아래쪽에 무엇이 있는지는 지금 포커스된 화면의 Page가 알려줌(useToastInset). 키보드는 Provider가 직접 봄
// ---------------------------------------------------------------------------
export type ToastKind = 'success' | 'error';
/** 토스트 오른쪽 버튼 하나 (예: 검토 목록 삭제 '되돌리기'). 있으면 조금 더 오래 보임 */
export interface ToastAction {
  label: string;
  onPress: () => void;
}
interface ToastState {
  id: number;
  message: string;
  kind: ToastKind;
  action?: ToastAction;
}
/** 화면 아래에서 토스트를 띄울 높이. base = 키보드가 없을 때(탭 막대·footer 위), overKeyboard = 키보드 위에 더 얹을 높이(footer가 키보드 위로 올라올 때) */
interface ToastInset {
  base: number;
  overKeyboard: number;
}
interface ToastApi {
  /** 띄운 토스트의 번호를 돌려준다 */
  show: (message: string, kind?: ToastKind, action?: ToastAction) => number;
  /** 그 토스트가 아직 보이면 내린다 */
  hide: (id: number) => void;
}
const ToastCtx = createContext<ToastApi>({ show: () => 0, hide: () => {} });
/** 홈 인디케이터 높이. 탭 화면 안의 useSafeAreaInsets().bottom은 탭 막대까지 더한 값(83)이라, 탭 막대를 덮는 시트와 팝업은 이것을 쓴다 */
const BottomInsetCtx = createContext<number | null>(null);
const useBottomInset = () => {
  const { bottom } = useSafeAreaInsets();
  return useContext(BottomInsetCtx) ?? bottom;
};
const ToastInsetCtx = createContext<(owner: number, inset: ToastInset | null) => void>(() => {});

const TOAST_MS = 2200;
/** 긴 안내를 다 읽을 수 있게 글자마다 더하는 시간. 두 문장짜리(약 45자)가 4초쯤 된다 */
const TOAST_MS_PER_CHAR = 90;
/** 버튼이 있는 토스트(되돌리기)가 보이는 시간 */
export const TOAST_ACTION_MS = 3000;
// iOS 26 떠 있는 탭 막대가 safe area 아래 경계에서 차지하는 높이(대략). NativeTabs는 높이를 주는 API가 없어서 상수
const TAB_BAR_HEIGHT = 56;
/** 탭 막대가 화면 끝에서부터 차지하는 높이. 홈 버튼이 있는 iPhone(SE)은 아래 inset이 0이어도 막대가 같은 높이에 떠 있다 */
const useTabBarRoom = () => {
  const homeBar = useBottomInset();
  return (Platform.OS === 'ios' ? Math.max(homeBar, 34) : homeBar) + TAB_BAR_HEIGHT;
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const [inset, setInset] = useState<{ owner: number; inset: ToastInset } | null>(null);
  const [keyboard, setKeyboard] = useState(0);
  const seq = useRef(0);
  const show = useCallback((message: string, kind: ToastKind = 'success', action?: ToastAction) => {
    seq.current += 1;
    setToast({ id: seq.current, message, kind, action });
    return seq.current;
  }, []);
  const hide = useCallback((id: number) => setToast((t) => (t?.id === id ? null : t)), []);
  const register = useCallback((owner: number, next: ToastInset | null) => {
    setInset((cur) => (next ? { owner, inset: next } : cur?.owner === owner ? null : cur));
  }, []);
  useEffect(() => {
    const showEv = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEv = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(showEv, (e) => setKeyboard(e.endCoordinates.height));
    const b = Keyboard.addListener(hideEv, () => setKeyboard(0));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  const value = useMemo(() => ({ show, hide }), [show, hide]);
  const homeBar = useSafeAreaInsets().bottom;
  return (
    <ToastCtx.Provider value={value}>
      <ToastInsetCtx.Provider value={register}>
        <BottomInsetCtx.Provider value={homeBar}>{children}</BottomInsetCtx.Provider>
        {toast && (
          <ToastView
            key={toast.id}
            toast={toast}
            inset={inset?.inset ?? null}
            keyboard={keyboard}
            onDone={() => hide(toast.id)}
            onAction={
              toast.action
                ? () => {
                    toast.action?.onPress();
                    hide(toast.id);
                  }
                : undefined
            }
          />
        )}
      </ToastInsetCtx.Provider>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}

/** Page를 쓰지 않는 탭 화면(저장 목록·설정)에서 토스트가 탭 막대를 덮지 않게 */
export function useTabToastInset() {
  useToastInset({ base: useTabBarRoom(), overKeyboard: 0 });
}

let insetOwnerSeq = 0;
/** 포커스된 동안만 이 화면의 아래 높이를 토스트에 알림 (Page가 씀) */
function useToastInset(inset: ToastInset) {
  const register = useContext(ToastInsetCtx);
  const [owner] = useState(() => ++insetOwnerSeq);
  const { base, overKeyboard } = inset;
  useFocusEffect(
    useCallback(() => {
      register(owner, { base, overKeyboard });
      return () => register(owner, null);
    }, [register, owner, base, overKeyboard]),
  );
}

function ToastView({
  toast,
  inset,
  keyboard,
  onDone,
  onAction,
}: {
  toast: ToastState;
  inset: ToastInset | null;
  keyboard: number;
  onDone: () => void;
  onAction?: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [anim] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const seqAnim = Animated.sequence([
      Animated.timing(anim, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.delay(toast.action ? TOAST_ACTION_MS : Math.max(TOAST_MS, toast.message.length * TOAST_MS_PER_CHAR)),
      Animated.timing(anim, { toValue: 0, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
    ]);
    seqAnim.start(({ finished }) => finished && onDone());
    return () => seqAnim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 키보드가 있으면 키보드(+ 그 위로 올라온 footer) 위, 없으면 탭 막대·footer 위, 아무것도 없으면 홈 인디케이터 위
  const bottom =
    (keyboard > 0 ? keyboard + (inset?.overKeyboard ?? 0) : Math.max(inset?.base ?? 0, insets.bottom)) + 8;
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] });
  return (
    <Animated.View pointerEvents={onAction ? 'box-none' : 'none'} style={[styles.toastWrap, { bottom, opacity: anim, transform: [{ translateY }] }]}>
      <View style={[styles.toast, { backgroundColor: c.inverse }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
        <View style={[styles.toastDot, { backgroundColor: toast.kind === 'error' ? c.error : c.success }]} />
        <Text lineBreakStrategyIOS="hangul-word" style={{ flex: 1, color: c.inverseText, fontSize: 14, fontWeight: '700' }}>
          {toast.message}
        </Text>
        {onAction && toast.action && (
          <Pressable onPress={onAction} accessibilityRole="button" hitSlop={12} style={{ paddingHorizontal: 4 }}>
            <Text style={{ color: c.inverseText, fontSize: 14, fontWeight: '700', textDecorationLine: 'underline' }}>
              {toast.action.label}
            </Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

/** 빈 화면 — 옅은 회색 큰 아이콘 + 안내 + 캡션. art를 주면 아이콘 대신 그린다 */
export function EmptyState({
  symbol,
  art,
  title,
  caption,
  compact = false,
}: {
  symbol: SFSymbolName;
  art?: ReactNode;
  title: string;
  caption?: string;
  compact?: boolean;
}) {
  const c = useColors();
  const size = compact ? 40 : 72;
  return (
    <View style={[styles.empty, compact ? { paddingVertical: 16 } : { paddingVertical: 64 }]} accessible accessibilityLabel={[title, caption].filter(Boolean).join('. ')}>
      {art ?? (
        <SymbolView
          name={symbolName(symbol)}
          size={size}
          tintColor={c.ghost}
          style={{ width: size, height: size }}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      )}
      <T v={compact ? 'text' : 'item'} style={{ color: c.sub, textAlign: 'center' }}>
        {title}
      </T>
      {caption && (
        <T v="caption" style={{ textAlign: 'center' }}>
          {caption}
        </T>
      )}
    </View>
  );
}

/** 목록 자리 로딩 — 스피너를 EmptyState 아이콘과 같은 자리에 (결과로 바뀔 때 자리가 안 튀게) */
export function LoadingBlock() {
  return (
    <View style={[styles.empty, { paddingVertical: 64 }]} accessibilityLabel={t.common.loading}>
      <View style={{ height: 72, justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    </View>
  );
}

/** 글자 자리 로딩 막대 — 결과가 숫자든 빈 상태 문구든 미리 단정하지 않게 */
export function Skeleton({ width, height, style }: { width: number | `${number}%`; height: number; style?: ViewStyle }) {
  const c = useColors();
  return <View style={[{ width, height, borderRadius: 6, backgroundColor: c.fillPressed }, style]} />;
}

export function Center({ children }: { children: ReactNode }) {
  return <View style={styles.center}>{children}</View>;
}

/** top: 상단 바. 연결이 느려도 기다리지 않고 나갈 수 있게 */
export function Loading({ top }: { top?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {top}
      <View style={styles.center} accessible accessibilityLabel={t.common.loading}>
        <ActivityIndicator />
      </View>
    </View>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  const c = useColors();
  return <T v="caption" style={{ color: c.error }}>{children}</T>;
}

const styles = StyleSheet.create({
  offlineBand: { paddingHorizontal: 20, paddingVertical: BAND_PAD },
  offlineText: { fontSize: 12, lineHeight: 16, fontWeight: '700', textAlign: 'center' },
  topBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topSide: { minWidth: 80, justifyContent: 'center' },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 16 },
  barText: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  content: { paddingHorizontal: 20, paddingTop: 16, gap: 16 },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 8 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  iconFlush: { marginRight: -12 },
  button: {
    minHeight: 52,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  buttonText: { fontSize: 15, fontWeight: '700', textAlign: 'center' },
  addRow: { minHeight: 48, borderWidth: 1, borderRadius: 12, justifyContent: 'center', paddingHorizontal: 17, paddingVertical: 6 },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  toggle: { width: TOGGLE_W, height: 28, borderRadius: 999, padding: 3, justifyContent: 'center' },
  toggleKnob: { width: TOGGLE_KNOB, height: TOGGLE_KNOB, borderRadius: TOGGLE_KNOB / 2 },
  toggleKnobSmall: { width: 14, height: 14, borderRadius: 7 },
  toggleSmall: { width: 32, height: 18, borderRadius: 9, padding: 2, paddingHorizontal: 2 },
  listItem: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  card: { borderRadius: 12, padding: 16, gap: 8 },
  chip: {
    minHeight: 32,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  sectionLabel: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  accordionHeader: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  progress: { height: 4, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 999 },
  sheet: { flexShrink: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingTop: 10, gap: 6 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 20, paddingRight: 8 },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetBody: { paddingHorizontal: 20, gap: 16 },
  sheetUnder: { position: 'absolute', left: 0, right: 0, top: '100%', height: 600 },
  dialogDim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 340, maxHeight: '100%', borderRadius: 12, overflow: 'hidden' },
  dialogBody: { padding: 20, gap: 12 },
  toastWrap: { position: 'absolute', left: 20, right: 20, zIndex: 1000, elevation: 10 },
  toast: { minHeight: 49, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  toastDot: { width: 8, height: 8, borderRadius: 4 },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
});
