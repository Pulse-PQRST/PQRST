// 검토할 표현 목록 (app/review.tsx) — 분석이 끝난 캡처를 모아 두고 하나씩 열어 고른다
export const review = {
  title: '검토할 표현',
  /** 5-2에서 저장하고 돌아왔을 때 토스트 (5-5) */
  savedToast: (n: number | string) => `저장했어요 · ${n}개`,
  deleted: '삭제했어요',
  /** 언어 칩 '전체 3' */
  allChip: (n: number) => `전체 ${n}`,
  emptyTitle: '검토할 표현이 없어요',
  emptyCaption: '다른 앱에서 문장이나 스크린샷을 공유하면\n분석이 끝난 뒤 여기에 모여요',
  swipeHint: '왼쪽으로 밀면 삭제할 수 있어요',

  /** 항목 오른쪽 상태 칩 — 저장됨은 t.common.saved */
  status: {
    analyzing: '분석 중…',
    failed: '실패',
    pending: '고르기',
  },

  /** 원문이 없고 이미지만 있을 때 원문 줄 */
  screenshotOne: '스크린샷 1장',
  /** 고를 후보 수 */
  candidates: (n: number) => `후보 ${n}개`,
  /** 이미 저장된 항목 — 'take off 외 2개 저장됨' */
  savedSummary: (expression: string, more: number) => `${expression}${more > 0 ? ` 외 ${more}개` : ''} 저장됨`,
  retrying: '다시 시도하는 중…',
  stuckRetry: '오래 걸려요 · 다시 시도 ›',
  /** 실패 사유(끝 마침표 뺀 것) + 다시 시도 */
  failedRetry: (reason: string) => `${reason} · 다시 시도 ›`,
};
