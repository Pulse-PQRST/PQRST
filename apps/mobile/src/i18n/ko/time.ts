// 날짜·시간 표기
export const time = {
  /** 지난 시각 (review.relativeTime) */
  //   \u00a0: 큰 글씨에서 '1분/전'으로 끊기지 않고 통째로 다음 줄로 넘어가게
  justNow: '방금\u00a0전',
  minutesAgo: (n: number) => `${n}분\u00a0전`,
  hoursAgo: (n: number) => `${n}시간\u00a0전`,
  daysAgo: (n: number) => `${n}일\u00a0전`,

  /** 다음 복습 날짜 (library.dueLabel) */
  today: '오늘',
  tomorrow: '내일',
  daysLater: (n: number) => `${n}일 후`,

  /** 시각 고르기 (TimePicker) */
  hour: '시',
  minute: '분',
  change: (value: string) => `${value} 바꾸기`,
};
