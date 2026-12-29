// 연속학습 보상 — 결과 화면(components/quiz/StreakRoll.tsx)과 홈 카드(components/home/StreakCard.tsx)가 같이 쓴다
//   React Native를 import하지 않음 (streak-reward.test.ts가 node로 바로 읽음)
import { localDate } from './dates.ts';
import { studiedOn } from './streak.ts';

/** 홈에서 보상을 보여 준 날을 기기에 적을 때 쓰는 이름. 계정을 바꾸면 따로 센다 */
export const rewardKey = (userId: string, lastStudyDate: string) => `${userId}:${lastStudyDate}`;

/**
 * 홈 카드에서 보상을 보여 줄 날의 이름. 보여 줄 것이 없으면 null
 *   마지막 학습일로 센다. 시간대를 옮겨 오늘 날짜가 뒤로 가도 두 번 나오지 않는다
 */
export function dueReward(userId: string, lastStudyDate: string | null, today: string, shown: string | null): string | null {
  if (!lastStudyDate || !studiedOn(lastStudyDate, today)) return null;
  const key = rewardKey(userId, lastStudyDate);
  return key === shown ? null : key;
}

/** 이 세트로 그날 목표를 처음 채웠는지. metBefore: 세트를 시작할 때 알던 마지막 학습일, startedAt: 세트를 시작한 때 (세션의 날짜) */
export const firstGoal = (goalMet: boolean | undefined, metBefore: string | null, startedAt: Date) =>
  goalMet === true && !studiedOn(metBefore, localDate(startedAt));

/** 둘 중 뒤의 날 */
export const laterDay = (a: string | null, b: string | null) => (!a || (b && b > a) ? b : a);

/** 결과 화면의 점 8개: 이레 전부터 오늘(6)까지와 내일(7). weekday는 0(일)~6(토) */
export function streakDots(streak: number, today: Date): { weekday: number; filled: boolean }[] {
  return Array.from({ length: 8 }, (_, i) => ({
    weekday: new Date(today.getFullYear(), today.getMonth(), today.getDate() + i - 6).getDay(),
    filled: i <= 6 && 6 - i < streak,
  }));
}
