// 문장에서 표현이 나온 자리 찾기 — 형광펜으로 칠할 조각으로 나눈다 (components/Marked.tsx)
import { findExpression } from './sentences.ts';

export interface HighlightPart {
  text: string;
  mark: boolean;
}

type Range = [start: number, end: number];

/** 표현 하나가 나온 자리. 连…都처럼 떨어진 문형은 조각을 차례로 모두 찾아야 한다 */
function rangesOf(sentence: string, expression: string): Range[] {
  const pieces = expression.split(/…|\.{3}/).map((x) => x.trim()).filter(Boolean);
  const out: Range[] = [];
  let from = 0;
  for (const piece of pieces) {
    const i = findExpression(sentence.slice(from), piece);
    if (i < 0) return [];
    out.push([from + i, from + i + piece.length]);
    from += i + piece.length;
  }
  return out;
}

export function highlightParts(sentence: string, expressions: (string | null | undefined)[]): HighlightPart[] {
  const ranges = expressions.flatMap((x) => (x ? rangesOf(sentence, x) : [])).sort((a, b) => a[0] - b[0]);
  const out: HighlightPart[] = [];
  let at = 0;
  for (let i = 0; i < ranges.length; ) {
    const [start] = ranges[i];
    let end = ranges[i][1];
    for (i++; i < ranges.length && ranges[i][0] <= end; i++) end = Math.max(end, ranges[i][1]);
    if (start > at) out.push({ text: sentence.slice(at, start), mark: false });
    out.push({ text: sentence.slice(start, end), mark: true });
    at = end;
  }
  if (at < sentence.length) out.push({ text: sentence.slice(at), mark: false });
  return out;
}
