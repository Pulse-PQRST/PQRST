/**
 * 화면에 보일 다음 복습 시각. 오늘 푼 카드는 기한이 몇 분 뒤여도(학습 단계) 오늘 덱에 다시 나오지 않고 내일 나온다
 *   React Native를 import하지 않음 (due.test.ts가 node로 바로 읽음)
 */
export function shownDue(due: string, lastReview: string | null, now = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return lastReview && new Date(lastReview) >= today && new Date(due) < tomorrow ? tomorrow.toISOString() : due;
}
