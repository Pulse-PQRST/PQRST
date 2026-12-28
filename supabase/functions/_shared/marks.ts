// 번역에서 정답에 해당하는 자리 — AI가 번역 안에 **로 표시한 것을 떼어 위치로 바꾼다 (quiz_items_v10, scripts/build-decks.ts)
//   번역은 기호 없는 글로 두고 위치만 따로 저장한다 (prompt.translation_marks). 옛 앱에 **가 보이지 않는다

/** 굵게 할 자리 [시작, 끝). 번역 문자열의 인덱스(UTF-16) */
export type Mark = [start: number, end: number];

/** '신발을 **벗어** 주세요' → 글과 위치. 짝이 안 맞거나 빈 표시가 있으면 기호만 떼고 ok가 false */
export function parseMarks(marked: string): { text: string; marks: Mark[]; ok: boolean } {
  const parts = marked.trim().split("**");
  const marks: Mark[] = [];
  let text = "";
  let ok = parts.length % 2 === 1;
  parts.forEach((p, i) => {
    const inner = p.trim();
    if (i % 2 === 1) {
      const start = text.length + p.indexOf(inner);
      if (inner) marks.push([start, start + inner.length]);
      else ok = false;
    }
    text += p;
  });
  return { text, marks: ok ? marks : [], ok };
}

/** 저장한 번역에 표시만 더한 것. 글자가 바뀌었거나 표시가 없으면 null */
export function marksFor(translation: string, marked: string): Mark[] | null {
  const x = parseMarks(marked);
  return x.marks.length && x.text === translation ? x.marks : null;
}
