// 번역에서 굵게 할 자리(prompt.translation_marks)로 글을 나눈다. 서버 _shared/marks.ts가 만든 위치
export interface MarkedPart {
  text: string;
  mark: boolean;
}

/** 이어 붙이면 원래 글. 위치가 글과 맞지 않으면 굵은 곳 없이 통째로 */
export function markedParts(text: string, marks: [number, number][] | null | undefined): MarkedPart[] {
  const out: MarkedPart[] = [];
  const push = (from: number, to: number, mark: boolean) => {
    if (to > from) out.push({ text: text.slice(from, to), mark });
  };
  let at = 0;
  for (const [from, to] of marks ?? []) {
    if (!(from >= at && to > from && to <= text.length)) return [{ text, mark: false }];
    push(at, from, false);
    push(from, to, true);
    at = to;
  }
  push(at, text.length, false);
  return out;
}
