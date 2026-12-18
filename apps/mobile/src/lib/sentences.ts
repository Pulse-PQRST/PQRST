// 공유 시트 1-3 문장 고르기 — 확장 JS 엔진의 Intl.Segmenter 지원이 불확실해서 정규식으로 나눈다
//   나누는 곳: 줄바꿈 · 문장 부호(. ! ? …) 뒤 공백 · 。！？ 뒤(공백 없어도). 약어(Sr., p. ej.)에서 잘못 끊기는 건
//   이어서 고르면 되니 허용. 메모리 때문에 앞 300문장만
export const MAX_SENTENCES = 300;

export function splitSentences(text: string): string[] {
  const out: string[] = [];
  const push = (x: string) => {
    if (x.trim()) out.push(x.trim());
  };
  for (const line of text.split(/\r?\n+/)) {
    const chars = [...line];
    let buf = '';
    for (let i = 0; i < chars.length && out.length < MAX_SENTENCES; i++) {
      const ch = chars[i];
      buf += ch;
      if ('。！？'.includes(ch)) {
        // 같은 부호가 이어지면(！！) 같이 넣고 끊음 — 공백 없어도
        while (i + 1 < chars.length && '。！？'.includes(chars[i + 1])) buf += chars[++i];
        push(buf);
        buf = '';
      } else if ('.!?…'.includes(ch)) {
        while (i + 1 < chars.length && '.!?…'.includes(chars[i + 1])) buf += chars[++i];
        const next = chars[i + 1];
        // 뒤가 공백이거나 줄 끝일 때만 (3.5 · e.g. 안쪽 마침표는 안 끊음)
        if (next === undefined || /\s/.test(next)) {
          push(buf);
          buf = '';
        }
      }
    }
    push(buf);
    if (out.length >= MAX_SENTENCES) return out.slice(0, MAX_SENTENCES);
  }
  return out;
}

const URL_LINE = /^\s*https?:\/\/\S+\s*$/i;
const TRAILING_URL = /\s+https?:\/\/\S+\s*$/i;

/**
 * Android 공유 글에 붙어 오는 출처 링크 떼기 (Chrome 등은 고른 문장 뒤 줄에 페이지 URL을 붙임)
 *   링크만 있는 줄과 글 맨 끝에 붙은 링크만 뗀다. 문장 중간 링크는 둔다. 링크뿐이면 빈 문자열
 */
export function stripSharedUrls(text: string): string {
  let t = text
    .split(/\r?\n/)
    .filter((line) => !URL_LINE.test(line))
    .join('\n')
    .trim();
  while (TRAILING_URL.test(t)) t = t.replace(TRAILING_URL, '').trim();
  return t;
}

/** 고른 문장들을 원래 순서로 잇기 — 。！？로 끝나면 띄어쓰기 없이 */
export function joinSentences(list: string[]): string {
  return list.reduce((acc, s, i) => (i === 0 ? s : /[。！？]$/.test(acc) ? acc + s : `${acc} ${s}`), '');
}

/** 1-3을 보여줄지: 2문장 이상이거나 300자 초과 */
export function needsSelection(text: string, maxChars: number): boolean {
  return [...text].length > maxChars || splitSentences(text).length >= 2;
}
