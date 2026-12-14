// 웹: 로컬 알림 없음 (plan.md §11.1) — notifications.ts와 같은 이름을 아무것도 하지 않게 둔다.
//   0-4는 '건너뛰기'처럼 처리, 설정의 알림 묶음은 숨김. 복습은 홈 '오늘의 퀴즈'로
import type { NotificationSettings } from './profile';
import { supabase } from './supabase';
import { typicalTime } from './notify-plan';

export { typicalTime } from './notify-plan';

/** 알림 시트는 웹에서 안 보이지만 같은 값을 돌려준다 */
export async function recentStudyTime(): Promise<string | null> {
  const { data } = await supabase
    .from('quiz_sessions')
    .select('completed_at')
    .not('completed_at', 'is', null)
    .order('completed_at', { ascending: false })
    .limit(7);
  return typicalTime((data ?? []).map((r) => r.completed_at as string));
}

export async function reschedule(_p: {
  settings: NotificationSettings;
  streak: number;
  lastStudyDate: string | null;
}): Promise<number> {
  return 0;
}

export async function requestPermission(): Promise<boolean> {
  return false;
}

export function useNotificationSync() {}
