// 앱에 들어오기 전 화면(회원가입, 동의, 온보딩)이 같이 쓰는 부품
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Logo, T, useColors } from './ui';

export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'center' }}>
      <T v="sub" style={{ textDecorationLine: 'underline' }}>
        {label}
      </T>
    </Pressable>
  );
}

export function FirstTop() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 16, paddingBottom: 8, paddingHorizontal: 20 }}>
      <Logo />
    </View>
  );
}

export function Heading({ title, sub }: { title: string; sub?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      <T v="display">{title}</T>
      {sub ? (
        <T v="text" style={{ color: c.sub }}>
          {sub}
        </T>
      ) : null}
    </View>
  );
}
