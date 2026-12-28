// 검토할 표현 목록 (app/review.tsx) — 분석이 끝난 캡처를 모아 두고 하나씩 열어 고른다
export const review = {
  title: '검토할 표현',
  /** 5-2에서 저장하고 돌아왔을 때 토스트 (5-5) */
  savedToast: (n: number | string) => `저장했어요 · ${n}개`,
  deleted: '삭제했어요',
  /** 언어 칩 '전체 3' */
  allChip: (n: number) => `전체 ${n}`,
  emptyTitle: '검토할 표현이 없어요',
  emptyCaption: '문장이나 스크린샷을 공유하면\u2028여기에서 확인할 수 있어요.',
  swipeHint: '왼쪽으로 밀어서 삭제',
  /** 밀었을 때 나오는 버튼의 화면 읽기 이름 */
  deleteLabel: (text: string) => `삭제, ${text}`,

  /** 항목 오른쪽 상태 칩 */
  status: {
    analyzing: '분석 중…',
    failed: '실패',
    pending: '고르기',
    saved: '저장됨',
    /** 저장했던 표현을 저장 목록에서 모두 지움 */
    removed: '지움',
    /** 자동 저장 — 고를 필요 없음 */
    savedCount: (n: number) => `저장됨 · ${n}개`,
  },

  /** 원문이 없고 이미지만 있을 때 원문 줄 */
  screenshotOne: '사진 1장',
  /** 고를 후보 수 */
  candidates: (n: number) => `후보 ${n}개`,
  /** 후보가 모두 '쉬운 단어 가리기'에 가려질 때 */
  onlyEasy: (n: number) => `쉬운 단어 가리기 (${n}개)`,
  /** 이미 저장된 항목 — 'take off 외 2개 저장됨' */
  savedSummary: (expression: string, more: number) => `${expression}${more > 0 ? ` 외 ${more}개` : ''} 저장됨`,
  retrying: '다시 시도하는 중…',
  stuckRetry: '오래 걸려요 · 다시\u00a0시도\u00a0›',
  /** 실패 사유(끝 마침표 뺀 것) + 다시 시도 */
  failedRetry: (reason: string) => `${reason} · 다시\u00a0시도\u00a0›`,
};
