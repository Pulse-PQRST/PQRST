/** 지금 이어지고 있는 연속 학습. 어제도 오늘도 목표를 채우지 않았으면 끊긴 것이라 0 (DB 값은 다음에 목표를 채울 때 바뀐다) */
export function currentStreak(streak: number, lastStudyDate: string | null, today: string): number {
  if (!lastStudyDate) return 0;
  const days = Math.round((Date.parse(today) - Date.parse(lastStudyDate)) / 86400000);
  return days <= 1 ? streak : 0;
}
