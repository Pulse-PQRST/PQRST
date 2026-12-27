// 문장에 밑줄과 형광 긋기 — 밑줄은 내가 공유한 문장, 형광은 AI가 찾아 준 표현 (docs/plan.md 부록 12/26)
//   복습하는 화면에서는 외울 표현만 보이게 밑줄 없이 형광만 쓴다. 형광은 버튼이나 배지에 쓰지 않는다
import type { StyleProp, TextStyle } from 'react-native';

import { useColors } from '@/components/ui';
import { highlightParts, type HighlightTarget, lineUnits } from '@/lib/highlight';
import type { Colors } from './palette';
import { Text } from './Text';

/** 형광으로 칠한 글자. 다크에서도 형광은 그대로라 글자와 밑줄은 늘 먹색 */
export const highlightStyle = (c: Colors): TextStyle => ({ fontWeight: '700', color: c.onHighlight, backgroundColor: c.highlight, textDecorationColor: c.onHighlight });

export function Marked({
  sentence,
  expressions,
  underline = false,
  style,
}: {
  sentence: string;
  expressions: HighlightTarget[];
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
            {/* iOS는 형광이 두 줄에 걸치면 글자가 없는 줄 끝까지 칠한다. 줄이 바뀔 수 있는 곳마다 나누고,
                같은 색이면 하나로 합쳐지므로 옆 조각과 눈에 안 띄게 다른 색을 쓴다 */}
            {lineUnits(p.text).map((unit, n) => (
              <Text key={n} style={n % 2 ? { backgroundColor: c.highlightAlt } : undefined}>
                {unit}
              </Text>
            ))}
          </Text>
        ) : (
          p.text
        ),
      )}
    </Text>
  );
}
