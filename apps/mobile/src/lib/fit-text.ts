// 큰 단어가 좁은 자리에서 'accommodati / on'처럼 단어 중간에 끊기지 않게 하는 글자 크기

/** 굵은 시스템 글꼴의 글자 폭 (글자 크기 = 1). 실제로 재면 소문자는 0.61 이하다 */
function charWidth(ch: string): number {
  if (/[mMwW]/.test(ch)) return ch === 'W' ? 0.98 : 0.87;
  if (/[ijlI.,:;'’|/]/.test(ch)) return 0.3;
  if (/[frt()-]/.test(ch)) return 0.42;
  return /\p{Lu}/u.test(ch) ? 0.74 : 0.6;
}

const CJK = /[\p{sc=Hangul}\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/u;

/** 줄은 띄어쓰기와 하이픈 뒤에서 바뀐다. 한글·한자·가나는 글자 사이에서 바뀌어도 되므로 세지 않는다 */
const longest = (text: string): number =>
  Math.max(
    0,
    ...text
      .split(/\s+|(?<=-)/)
      .filter((w) => !CJK.test(w))
      .map((w) => [...w.normalize('NFC')].reduce((sum, ch) => sum + charWidth(ch), 0)),
  );

/** 글 전체의 폭 (글자 크기 = 1) */
const totalWidth = (text: string): number =>
  [...text].reduce((sum, ch) => sum + (CJK.test(ch) ? 1 : /\s/.test(ch) ? 0.3 : charWidth(ch)), 0);

/** 큰 글씨(36pt)로 세 줄을 넘는 글. 문장을 통째로 저장하면 표현과 뜻이 이렇게 길다 */
export const isLong = (text: string): boolean => totalWidth(text.normalize('NFC')) > 24;

/** 긴 글은 앞부분만. 띄어 쓰는 언어는 낱말 사이에서 자른다 */
export function shorten(text: string): string {
  if (!isLong(text)) return text;
  const chars = [...text.normalize('NFC')];
  while (totalWidth(chars.join('')) > 14) chars.pop();
  const head = chars.join('');
  return `${/\s/.test(head) ? head.replace(/\s+\S*$/, '') : head}…`;
}

/** 가장 긴 단어가 한 줄에 들어가는 글자 크기. 이미 들어가면 size 그대로 */
export function fitSize(text: string, size: number, width: number): number {
  const w = longest(text);
  return w * size > width ? Math.floor(width / w) : size;
}
