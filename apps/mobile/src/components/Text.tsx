// RN의 Text 대신 쓴다. 앱을 켜 둔 채 기기 글씨 크기를 바꾸고 돌아와도 바로 따라간다
//   RN은 이미 그린 글자를 다시 재지 않아 입력칸만 커지고 나머지는 앱을 껐다 켤 때까지 그대로다
//   (RN의 enableFontScaleChangesUpdatingLayout이 꺼져 있음). key를 바꿔 글자만 새로 만든다. 화면 상태는 그대로다
import type { ReactNode } from 'react';
import { Text as RNText, type TextProps, useWindowDimensions } from 'react-native';

export function Text({ children, ...props }: TextProps) {
  const { fontScale } = useWindowDimensions();
  return (
    <RNText key={fontScale} {...props}>
      {Array.isArray(children) ? children.map(keepDot) : keepDot(children)}
    </RNText>
  );
}

/** 가운뎃점을 앞말에 붙인다. 줄이 바뀔 때 다음 줄 맨 앞에 점만 떨어지지 않게 */
const keepDot = (x: ReactNode) => (typeof x === 'string' ? x.replaceAll(' · ', '\u00a0· ') : x);
