// 복습 알림 (notify-plan) — OS 알림으로 나가는 제목·본문
export const notify = {
  /** 8-1 일반: 회차마다 다른 표현 */
  expressionTitle: (expr: string) => `${expr}, 기억나시나요?`,
  expressionBody: '지금 복습하기',

  /** Streak 지키기 — 21:00 · 22:30 · 23:30 */
  streak1Title: '아직 오늘 학습을 완료하지 않았어요.',
  streak1Body: (n: number) => `연속 ${n}일째 — 오늘도 이어가요`,
  streak2Title: (n: number) => `${n}일 Streak이 곧 끊겨요`,
  streak2Body: '자정 전에 오늘 목표를 완료해 주세요',
  streak3Title: 'Streak이 끊기기 전까지 30분 남았어요',
  streak3Body: (n: number) => `${n}일 연속 기록을 유지하세요`,
};
