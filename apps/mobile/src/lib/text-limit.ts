/** captures_text_len CHECK와 같은 값 */
export const TEXT_MAX_CHARS = 300;

/** 서로게이트 쌍을 한 글자로 센다 (서버 `[...text].length`와 같게) */
export function charCount(s: string): number {
  return [...s.trim()].length;
}
