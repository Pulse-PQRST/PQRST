// 카드에서 크게 보이는 단어. 글자를 크게 쓰는 기기나 긴 단어에서도 단어 중간이 끊기지 않게 크기를 맞춘다
import { type StyleProp, type TextStyle, useWindowDimensions } from 'react-native';

import { fitSize, isLong } from '@/lib/fit-text';

import { T } from './ui';

interface Props {
  children: string;
  size: number;
  /** 문장처럼 긴 글일 때의 크기. 없으면 size 그대로 */
  longSize?: number;
  /** 기기 글자 크기를 어디까지 따를지. 없으면 끝까지 */
  maxScale?: number;
  /** 화면 가장자리에서 글자까지, 한쪽 */
  inset: number;
  style?: StyleProp<TextStyle>;
}

export function BigWord({ children, size, longSize = size, maxScale = Infinity, inset, style }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const fontSize = fitSize(children, (isLong(children) ? longSize : size) * Math.min(fontScale, maxScale), width - inset * 2);
  return (
    <T allowFontScaling={false} style={[{ fontWeight: '700' }, style, { fontSize, lineHeight: Math.round(fontSize * 1.22) }]}>
      {children}
    </T>
  );
}
