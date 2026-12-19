// 복습 알림 (notify-plan) — OS 알림으로 나가는 제목·본문
export const notify = {
  /** 8-1 일반: 회차마다 다른 표현 */
  expressionTitle: (expr: string) => `${expr}, 기억나시나요?`,
  expressionBody: '지금 복습하러 가기',

  /** Streak 지키기 — 21:00 · 22:30 · 23:30 */
  streak1Title: '오늘 학습 아직이에요',
  streak1Body: (n: number) => `연속 ${n}일째 — 오늘도 이어가요`,
  streak2Title: (n: number) => `${n}일 Streak이 곧 끊겨요`,
  streak2Body: '지금 몇 문제만 풀어도 이어져요',
  streak3Title: '30분 남았어요, 카드 5장만!',
  streak3Body: (n: number) => `${n}일 연속 기록을 지켜요`,
};
