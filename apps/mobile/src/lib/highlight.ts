// 문장에서 표현이 나온 자리 찾기 — 형광펜으로 칠할 조각으로 나눈다 (components/Marked.tsx)
import { targetRanges } from './cloze.ts';
import { findExpression } from './text-match.ts';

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
    // 활용형이라 그대로 없으면(食べる → 食べた) 한자 줄기(食)로. 요미가나를 켰을 때와 같은 자리를 칠한다
    if (i < 0) return pieces.length === 1 ? targetRanges(sentence, piece) : [];
    out.push([from + i, from + i + piece.length]);
    from += i + piece.length;
  }
  return out;
}

/** 칠할 표현. 여러 문장짜리 글이면 그 표현을 뽑은 문장(within)도 준다. 앞 문장에 같은 말이 있어도 뽑은 문장의 것을 칠한다 */
export type HighlightTarget = string | null | undefined | { expression: string; within: string | null };

function targetRangesIn(text: string, x: HighlightTarget): Range[] {
  if (!x) return [];
  if (typeof x === 'string') return rangesOf(text, x);
  const at = x.within ? text.indexOf(x.within) : -1;
  const found = at < 0 ? [] : rangesOf(x.within!, x.expression).map(([s, e]): Range => [at + s, at + e]);
  return found.length ? found : rangesOf(text, x.expression);
}

export function highlightParts(sentence: string, expressions: HighlightTarget[]): HighlightPart[] {
  const ranges = expressions.flatMap((x) => targetRangesIn(sentence, x)).sort((a, b) => a[0] - b[0]);
  const out: HighlightPart[] = [];
  let at = 0;
  for (let i = 0; i < ranges.length; ) {
    const [start] = ranges[i];
    let end = ranges[i][1];
    for (i++; i < ranges.length && ranges[i][0] <= end; i++) end = Math.max(end, ranges[i][1]);
    if (start > at) out.push({ text: sentence.slice(at, start), mark: false });
    // 줄바꿈까지 칠하면 형광이 줄 끝까지 번진다
    for (const text of sentence.slice(start, end).split(/([\r\n]+)/)) if (text) out.push({ text, mark: !/^[\r\n]/.test(text) });
    at = end;
  }
  if (at < sentence.length) out.push({ text: sentence.slice(at), mark: false });
  return out;
}

/** 줄이 바뀔 수 있는 곳에서 나눈 조각 (낱말 · 빈칸 · 한자와 가나는 한 글자씩) */
export const lineUnits = (text: string): string[] =>
  text.match(/\s+|[\u3040-\u30ff\u3400-\u9fff]|[^\s\u3040-\u30ff\u3400-\u9fff]+/g) ?? [];
