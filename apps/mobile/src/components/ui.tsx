// 기본 컴포넌트만 (판단 원칙 2: 디자인은 최소로). 다크 모드에서 글자가 안 보이지 않게 색만 맞춘다.
// 2차 피드백: 체크박스는 원형·우측 끝, '취소'는 '저장'과 같은 크기(색·굵기만 다르게), 행 전체 터치
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextProps,
  useColorScheme,
  View,
  type ViewStyle,
} from 'react-native';

export function useColors() {
  const dark = useColorScheme() === 'dark';
  return dark
    ? {
        text: '#FFFFFF',
        sub: '#9A9A9F',
        bg: '#000000',
        card: '#1C1C1E',
        border: '#38383A',
        accent: '#0A84FF',
        danger: '#FF453A',
        success: '#30D158',
        inverse: '#FFFFFF',
        inverseText: '#000000',
      }
    : {
        text: '#000000',
        sub: '#6C6C70',
        bg: '#F2F2F7',
        card: '#FFFFFF',
        border: '#C6C6C8',
        accent: '#007AFF',
        danger: '#D70015',
        success: '#248A3D',
        inverse: '#000000',
        inverseText: '#FFFFFF',
      };
}

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={[styles.screen, { flex: 1 }]}>{children}</View>;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen}>
      {children}
    </ScrollView>
  );
}

export function Title(props: TextProps) {
  const c = useColors();
  return <Text {...props} style={[styles.title, { color: c.text }, props.style]} />;
}

export function Heading(props: TextProps) {
  const c = useColors();
  return <Text {...props} style={[styles.heading, { color: c.text }, props.style]} />;
}

export function Body(props: TextProps) {
  const c = useColors();
  return <Text {...props} style={[styles.body, { color: c.text }, props.style]} />;
}

export function Sub(props: TextProps) {
  const c = useColors();
  return <Text {...props} style={[styles.body, { color: c.sub }, props.style]} />;
}

export function Small(props: TextProps) {
  const c = useColors();
  return <Text {...props} style={[styles.small, { color: c.sub }, props.style]} />;
}

/** 큰 버튼. primary=채움, secondary=같은 크기 테두리 (2차 피드백 9-4) */
export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const c = useColors();
  const filled = kind === 'primary';
  const color = kind === 'danger' ? c.danger : c.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        filled ? { backgroundColor: disabled ? c.border : color } : { borderColor: color, borderWidth: 1 },
        pressed && { opacity: 0.7 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={filled ? '#FFFFFF' : color} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            { color: filled ? '#FFFFFF' : disabled ? c.sub : color, fontWeight: filled ? '600' : '400' },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/** 원형 체크 (우측 끝) — 선택 시 채움 */
export function Check({ checked }: { checked: boolean }) {
  const c = useColors();
  return (
    <View
      style={[styles.check, checked ? { backgroundColor: c.accent, borderColor: c.accent } : { borderColor: c.border }]}
    >
      {checked && <Text style={styles.checkMark}>✓</Text>}
    </View>
  );
}

/** 행 전체가 눌리는 목록 행 */
export function Row({
  children,
  onPress,
  right,
  style,
}: {
  children: ReactNode;
  onPress?: () => void;
  right?: ReactNode;
  style?: ViewStyle;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: c.card }, pressed && onPress && { opacity: 0.6 }, style]}
    >
      <View style={{ flex: 1, gap: 2 }}>{children}</View>
      {right}
    </Pressable>
  );
}

/** 크고 굵은 화살표 (2차 피드백 5-2) */
export function Chevron() {
  const c = useColors();
  return <Text style={[styles.chevron, { color: c.sub }]}>›</Text>;
}

/** 선택 배지: 검은 배경 + 흰 글자 (2차 피드백 9-1) */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        selected ? { backgroundColor: c.inverse, borderColor: c.inverse } : { borderColor: c.border },
      ]}
    >
      <Text style={{ color: selected ? c.inverseText : c.text, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card }, style]}>{children}</View>;
}

export function Center({ children }: { children: ReactNode }) {
  return <View style={styles.center}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 12 },
  title: { fontSize: 28, fontWeight: '700' },
  heading: { fontSize: 20, fontWeight: '600' },
  body: { fontSize: 16 },
  small: { fontSize: 13 },
  button: { minHeight: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonText: { fontSize: 17 },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  checkMark: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12 },
  chevron: { fontSize: 28, fontWeight: '600', marginTop: -4 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  card: { borderRadius: 12, padding: 14, gap: 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
});
