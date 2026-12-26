// 문장에 밑줄과 형광 긋기 — 밑줄은 내가 공유한 문장, 형광은 AI가 찾아 준 표현 (docs/plan.md 부록 12/26)
//   복습하는 화면에서는 외울 표현만 보이게 밑줄 없이 형광만 쓴다. 형광은 버튼이나 배지에 쓰지 않는다
import type { StyleProp, TextStyle } from 'react-native';
import { Text } from 'react-native';

import { useColors } from '@/components/ui';
import { highlightParts } from '@/lib/highlight';
import type { Colors } from './palette';

/** 형광으로 칠한 글자. 다크에서도 형광은 그대로라 글자는 늘 먹색 */
export const highlightStyle = (c: Colors): TextStyle => ({ fontWeight: '700', color: c.onHighlight, backgroundColor: c.highlight });

export function Marked({
  sentence,
  expressions,
  underline = false,
  style,
}: {
  sentence: string;
  expressions: (string | null | undefined)[];
  /** 내가 공유한 문장이면 밑줄 */
  underline?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const c = useColors();
  return (
    <Text style={[style, underline && { textDecorationLine: 'underline', textDecorationColor: c.pen }]}>
      {highlightParts(sentence, expressions).map((p, i) =>
        p.mark ? (
          <Text key={i} style={highlightStyle(c)}>
            {p.text}
          </Text>
        ) : (
          p.text
        ),
      )}
    </Text>
  );
}
