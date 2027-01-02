// 웹의 복습 알림 — 아직 없다. notifications.ts와 같은 이름을 아무것도 하지 않게 둔다 (docs/web-temp-plan.md 3)
//   온보딩과 설정의 알림 묶음은 웹에서 숨긴다
export function setSolving(_on: boolean) {}
export async function clearNotifications(): Promise<void> {}
export const requestPermission = async () => false;
export const resyncNotifications = () => {};
export function useNotificationSync() {}
