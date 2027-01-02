// 로고 글자 — Pullin 뒤에 앱 아이콘과 같은 모양의 따옴표 하나
//   iOS 공유 확장(targets/share)도 쓴다. 그래서 react-native 말고는 아무것도 가져오지 않는다
import type { ComponentRef, ReactNode, Ref } from 'react';
import { type ColorValue, Image, Platform, StyleSheet, Text, View } from 'react-native';

export const NAME = 'Pullin’';

// 아이콘(scripts/render-icon.swift)의 따옴표를 작은 크기에 맞게 꼬리만 굵게 한 것. 84×142, 색은 tintColor로 입힌다
//   확장 번들에 그림 파일을 따로 싣지 않으려고 코드에 넣었다
export const MARK =
  'data:image/png;base64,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';

/** 줄 높이. 글꼴의 원래 높이(SF 1.19, Roboto 1.17)에 가깝게 둬야 따옴표 위치가 맞는다 */
export const LINE = 1.2;
/** 줄 맨 위에서 대문자 P의 윗선까지 (글자 크기 대비) */
export const CAP_TOP = Platform.OS === 'ios' ? 0.25 : 0.23;

/**
 * children을 주면 이름 대신 그것을 그린다 (첫 화면에서 언어마다 바뀌는 글자)
 * markColor, markRef: 따옴표만 따로 (홈에서 마스코트가 뛰어올라 따옴표가 된다)
 */
export function Wordmark({
  size,
  color,
  children,
  markColor = color,
  markRef,
}: {
  size: number;
  color: ColorValue;
  children?: ReactNode;
  markColor?: ColorValue;
  markRef?: Ref<ComponentRef<typeof Image>>;
}) {
  return (
    <View style={styles.row} accessible accessibilityRole="text" accessibilityLabel={NAME}>
      {children ?? (
        <Text allowFontScaling={false} style={[styles.word, { color, fontSize: size, lineHeight: size * LINE }]}>
          Pullin
        </Text>
      )}
      <Image
        ref={markRef}
        source={{ uri: MARK }}
        fadeDuration={0}
        style={{
          width: (size * 0.4 * 84) / 142,
          height: size * 0.4,
          marginTop: size * CAP_TOP,
          marginLeft: size * 0.06,
          tintColor: markColor,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  word: { fontWeight: '700', includeFontPadding: false },
});
