// 표현 상세(9-3)·편집(9-4)·뜻 추가 모달 (app/expression/[id]/index.tsx · edit.tsx · add-sense.tsx)
export const expression = {
  /** 상세·편집 카드 아래 줄 — 누르면 뜻 추가 모달 */
  addSenseRow: '+ 뜻 추가',
  /** 문맥이 하나도 없는 뜻 */
  noExample: '예문 없음',
  /** 뜻 입력칸 이름 (편집·뜻 추가) */
  meaning: '뜻',

  /** 9-3 상세 */
  detail: {
    deleteTitle: '이 표현을 삭제할까요?',
    deleteMessage: '저장한 뜻과 문맥, 퀴즈 기록이 함께 사라져요.',
    /** 학습 기록 칸 — 값 `3번` + 이름 '저장함' */
    savedTimes: (n: number) => `${n}번`,
    savedLabel: '저장함',
    nextReview: '다음 복습',
    savedDate: '저장일',
    /** 문맥 줄을 누르면 — 화면 읽기 힌트 */
    showFullContext: '문맥 전체 보기',
    collapseOlder: '지난 문맥 접기',
    /** 지난 문맥 n개 펼치기 */
    showOlder: (n: number) => `+${n} 이전 ›`,
  },

  /** 9-4 편집 */
  edit: {
    discardTitle: '저장하지 않고 나갈까요?',
    discardMessage: '고친 뜻·팁, 삭제, 새로 추가한 뜻이 모두 반영되지 않아요.',
    discard: '나가기',
    keepEditing: '계속 편집',
    saving: '저장 중…',
    baseForm: '기본형',
    posGender: '품사 · 성',
    /** 뜻 아코디언 제목 — 뜻 1 · meaning */
    senseTitle: (n: number, meaning: string) => `뜻 ${n} · ${meaning}`,
    tipLabel: '팁 (선택)',
    tipPlaceholder: '외우는 요령, 자주 같이 쓰는 말 등',
    exampleSource: '예문 · 출처',
    /** 마지막 남은 뜻은 지울 수 없을 때 */
    keepOneSense: '뜻은 1개 이상 남아야 해요 (표현을 지우려면 상세 화면에서 삭제)',
    deleteSense: '이 뜻 삭제',
    /** 아직 저장 안 한 새 뜻 */
    newSense: (meaning: string) => `새 뜻 · ${meaning}`,
    newSenseExample: (example: string) => `예문: ${example}`,
    addedOnSave: '저장하면 추가돼요',
    /** 새 뜻 빼기 버튼 — 화면 읽기 */
    removeNewSense: (meaning: string) => `새 뜻 ${meaning} 빼기`,
  },

  /** 뜻 추가 모달 */
  addSense: {
    title: '뜻 추가',
    adding: '추가 중…',
    addFailed: '추가하지 못했어요',
    meaningPlaceholder: '뜻',
    exampleLabel: '예문 (선택)',
    examplePlaceholder: '예문',
    autoQuestionsHint: '예문을 지정하지 않으면 자동으로 문제가 생성돼요',
  },
};
