// RN의 Text 대신 쓴다. 앱을 켜 둔 채 기기 글씨 크기를 바꾸고 돌아와도 바로 따라간다
//   RN은 이미 그린 글자를 다시 재지 않아 입력칸만 커지고 나머지는 앱을 껐다 켤 때까지 그대로다
//   (RN의 enableFontScaleChangesUpdatingLayout이 꺼져 있음). key를 바꿔 글자만 새로 만든다. 화면 상태는 그대로다
import type { ReactNode } from 'react';
import { Text as RNText, type TextProps, useWindowDimensions } from 'react-native';

import { keepTogether, softBreaks } from '@/lib/text-match';

export function Text({ children, ...props }: TextProps) {
  const { fontScale } = useWindowDimensions();
  const keep = (x: ReactNode) => (typeof x === 'string' ? keepTogether(softBreaks(x, fontScale > 1.3)) : x);
  return (
    <RNText key={fontScale} {...props}>
      {Array.isArray(children) ? children.map(keep) : keep(children)}
    </RNText>
  );
}
