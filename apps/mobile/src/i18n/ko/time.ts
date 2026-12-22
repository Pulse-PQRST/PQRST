// 날짜·시간 표기
export const time = {
  /** 지난 시각 (review.relativeTime) */
  justNow: '방금 전',
  minutesAgo: (n: number) => `${n}분 전`,
  hoursAgo: (n: number) => `${n}시간 전`,
  daysAgo: (n: number) => `${n}일 전`,

  /** 다음 복습 날짜 (library.dueLabel) */
  today: '오늘',
  tomorrow: '내일',
  daysLater: (n: number) => `${n}일 후`,

  /** 시각 고르기 (TimePicker) */
  hour: '시',
  minute: '분',
  change: (value: string) => `${value} 바꾸기`,
};
