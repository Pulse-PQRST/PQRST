/** 지금 이어지고 있는 연속 학습. 어제도 오늘도 목표를 채우지 않았으면 끊긴 것이라 0 (DB 값은 다음에 목표를 채울 때 바뀐다) */
export function currentStreak(streak: number, lastStudyDate: string | null, today: string): number {
  if (!lastStudyDate) return 0;
  const days = Math.round((Date.parse(today) - Date.parse(lastStudyDate)) / 86400000);
  return days <= 1 ? streak : 0;
}

/** 오늘 목표를 채웠는지. 서쪽으로 비행하면 마지막 학습일이 오늘보다 하루 뒤일 수 있다. 서버도 그날을 채운 날로 본다 (study_goal) */
export const studiedOn = (lastStudyDate: string | null, today: string) => !!lastStudyDate && lastStudyDate >= today;

/** 이틀 넘게 지난 세션인지. 그 날짜로는 연속학습이 이어지지 않는다 (서버 mark_study_day) */
export function isStaleSession(startedAt: Date, now = new Date()): boolean {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return startedAt < yesterday;
}
