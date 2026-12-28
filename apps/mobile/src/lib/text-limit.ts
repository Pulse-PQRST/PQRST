/** captures_text_len CHECK와 같은 값 */
export const TEXT_MAX_CHARS = 300;

/** 서로게이트 쌍을 한 글자로 센다 (서버 `[...text].length`와 같게) */
export function charCount(s: string): number {
  return [...s.trim()].length;
}

/**
 * 입력칸에 max자까지만 남긴다 (next.length와 같은 단위). 이미 꽉 찼으면 새로 친 것을 받지 않고, 붙여넣은 것이 넘치면 그 뒤쪽을 자른다
 *   커서가 가운데여도 원래 있던 글은 잘리지 않는다
 */
export function limitText(prev: string, next: string, max: number): string {
  if (next.length <= max) return next;
  let tail = 0;
  while (tail < prev.length && prev.at(-1 - tail) === next.at(-1 - tail)) tail++;
  let start = 0;
  while (start < prev.length - tail && prev[start] === next[start]) start++;
  // 바뀐 것이 한 글자까지면 친 것이다 (각 → 가가). 그보다 많으면 골라 둔 글 위에 붙여넣은 것이라 받는다
  if (prev.length >= max && prev.length - tail - start <= 1) return prev;
  const head = next.slice(0, max - tail).replace(/[\ud800-\udbff]$/, ''); // 이모지를 반으로 자르지 않게
  return head + next.slice(next.length - tail);
}
