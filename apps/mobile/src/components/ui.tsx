// 기본 컴포넌트만 (판단 원칙 2: 디자인은 최소로). 다크 모드에서 글자가 안 보이지 않게 색만 맞춘다.
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, type TextProps, useColorScheme } from 'react-native';

function useColors() {
  const dark = useColorScheme() === 'dark';
  return { text: dark ? '#FFFFFF' : '#000000', sub: dark ? '#9A9A9F' : '#6C6C70' };
}

export function Screen({ children }: { children: ReactNode }) {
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

export function Body(props: TextProps) {
  const c = useColors();
  return <Text {...props} style={[styles.body, { color: c.text }, props.style]} />;
}

export function Sub(props: TextProps) {
  const c = useColors();
  return <Text {...props} style={[styles.body, { color: c.sub }, props.style]} />;
}

const styles = StyleSheet.create({
  screen: { padding: 20, gap: 12 },
  title: { fontSize: 28, fontWeight: '700' },
  body: { fontSize: 16 },
});
