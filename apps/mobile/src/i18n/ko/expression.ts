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
    deleteMessage: '저장한 뜻과 문맥, 학습 기록이 함께 사라지고\u2028되돌릴 수 없어요.',
    /** 학습 기록 칸 — 값 `3회` + 이름 '저장 횟수' */
    savedTimes: (n: number) => `${n}회`,
    savedLabel: '저장 횟수',
    nextReview: '다음 복습',
    /** 표현을 처음 만든 날 (created_at) */
    savedDate: '처음 저장',
    /** 문맥 줄을 누르면 한 줄 ↔ 전체 — 화면 읽기 힌트, 지금 상태에 따라 */
    showContext: '문맥 표시',
    hideContext: '문맥 숨김',
    collapseOlder: '이전 문맥 숨김',
    /** 이전 문맥 n개 펼치기 */
    showOlder: (n: number) => `이전 문맥 +${n}`,
  },

  /** 9-4 편집 */
  edit: {
    discardTitle: '저장하지 않고 나갈까요?',
    discardMessage: '변경사항이 모두 사라져요.',
    discard: '나가기',
    keepEditing: '계속',
    saving: '저장 중…',
    baseForm: '기본형',
    /** 잠긴 칸 이름 — 성(grammar.gender)이 있으면 posGender, 없으면 pos */
    posGender: '품사 · 성',
    pos: '품사',
    /** 지우기로 한 뜻의 '되돌리기' — 화면 읽기 */
    undoLabel: (n: number) => `${n}번 뜻 되돌리기`,
    /** 뜻 아코디언 제목 — 뜻 1 · meaning */
    senseTitle: (n: number, meaning: string) => `뜻 ${n}${meaning.trim() ? ` · ${meaning}` : ''}`,
    /** 여러 뜻 중 하나를 비웠을 때. 비우면 저장할 수 없다. 뜻이 하나뿐이면 needSense */
    meaningRequired: '뜻을 적어 주세요.',
    tipLabel: '팁 (선택)',
    tipPlaceholder: '자주 쓰이는 형태 등',
    exampleSource: '예문 · 출처',
    /** 저장하려는데 다른 기기에서 뜻을 지웠을 때 */
    changedElsewhere: '다른 기기에서 지운 뜻이 있어 새로 불러왔어요.',
    /** 마지막 남은 뜻은 지울 수 없을 때 */
    keepOneSense: '뜻이 하나뿐이라 삭제할 수 없어요',
    /** 뜻을 지운 뒤 새로 적은 뜻까지 빼서 하나도 안 남았거나, 하나뿐인 뜻을 비웠을 때 */
    needSense: '뜻이 하나 이상 필요해요.',
    deleteSense: '이 뜻 삭제',
    /** 아직 저장 안 한 새 뜻 */
    newSense: (meaning: string) => `새 뜻 · ${meaning}`,
    newSenseExample: (example: string) => `예문: ${example}`,
    addedOnSave: '저장하면 추가돼요',
    /** 새 뜻 빼기 버튼 — 화면 읽기 */
    removeNewSense: (meaning: string) => `새 뜻 ${meaning} 삭제`,
  },

  /** 뜻 추가 모달 */
  addSense: {
    title: '뜻 추가',
    adding: '추가 중…',
    addFailed: '뜻을 추가하지 못했어요. 다시 시도해 주세요.',
    /** 같은 뜻이 이미 있어서 넣지 않음 */
    exists: (meaning: string) => `이미 있는 뜻이에요: ${meaning}`,
    meaningPlaceholder: '이 표현의 다른 뜻',
    exampleLabel: '예문 (선택)',
    examplePlaceholder: '이 뜻으로 쓰인 문장',
    autoQuestionsHint: '예문을 적지 않아도 AI가 복습 문제를 만들어요',
  },
};
