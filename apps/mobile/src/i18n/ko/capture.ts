// 검토 상세 — 캡처 하나에서 저장할 표현 고르기 (app/capture/[id].tsx · components/capture/ · ImageTools)
export const capture = {
  /** 상세 화면 틀 (app/capture/[id].tsx) */
  detail: {
    title: '표현 고르기',
    deleteTitle: '이 항목을 삭제할까요?',
    deleteBody: '아직 저장하지 않은 표현은 사라져요.',
    /** 직접 적은 표현이나 고친 뜻이 있는데 나갈 때 */
    discardTitle: '저장하지 않고 나갈까요?',
    discardBody: '직접 적은 내용이 사라져요.',
    discard: '나가기',
    keepPicking: '계속',
    /** 직접 적은 표현이나 고친 뜻이 있는데 영역을 다시 지정할 때. 본문은 discardBody */
    recropTitle: '영역을 다시 지정할까요?',
    recrop: '다시 지정',
    /** 영역 다시 지정 → 서버가 거절 (이미 검토·저장함) */
    recropUnavailable: '지금은 다시 인식할 수 없어요.',
    analyzing: '분석 중이에요 · 길면 1분 정도 걸릴 수 있어요',
  },

  /** 저장 버튼 — 고르기·실패 화면 공통 */
  saveSelected: (n: number) => `선택한 ${n}개 저장`,

  /** 5-2 표현 고르기 (Picker) */
  picker: {
    /** 아무것도 안 골랐을 때 저장 버튼 */
    pickPrompt: '저장할 표현을 골라 주세요',
    /** 쉬운 단어 가리기 켜기/끄기 — '쉬운 단어 가리기 ●' */
    hideEasy: (on: boolean) => `쉬운 단어 가리기 ${on ? '●' : '○'}`,
    /** 화면 읽기용 — 켜짐·꺼짐은 상태로 읽는다 */
    hideEasyLabel: '쉬운 단어 가리기',
    candidatesLabel: '후보 표현',
    onlyEasy: '쉬운 단어라서 모두 가려졌어요.\n‘쉬운 단어 가리기’를 꺼 보세요.',
    addManual: '+ 후보에 없으면 직접 입력',
    /** 자동으로 다 저장해서 남은 후보가 없을 때 */
    addManualOnly: '+ 직접 입력',
    /** 화면 읽기 동작: 펼치지 않고 고르기 */
    check: '고르기',
    /** 다의어 행 오른쪽 '뜻 3개' */
    senseCount: (n: number) => `뜻 ${n}개`,
    /** 펼친 뜻 아래 상태 */
    senseInContext: '이 문장에서 쓰인 뜻',
  },

  /** 뜻 고치기 (Picker의 연필 버튼·시트) */
  editMeaning: {
    title: '뜻 고치기',
    /** 펼친 뜻마다 연필 버튼 — 화면 읽기 */
    nth: (n: number) => `${n}번 뜻 고치기`,
    placeholder: '뜻',
    note: '고친 뜻은 새 뜻으로 저장돼요',
  },

  /** 자동 저장됨 (Picker 위쪽) */
  autoSaved: {
    title: '자동 저장된 표현',
    removed: '저장한 표현을 지웠어요',
    /** 추천하지 않아 저장하지 않은 후보와 직접 입력 위 */
    more: '더 저장할 표현이 있나요?',
  },

  /** 분석 실패·멈춤 (Outcomes.Failed) */
  failed: {
    stuck: '분석이 오래 걸리고 있어요',
    hintImage: '다시 시도하거나, 인식 영역을 다시 지정하거나,\u2028저장할 표현을 직접 입력할 수 있어요',
    hint: '다시 시도하거나, 저장할 표현을 직접 입력할 수 있어요',
    /** 다시 시도해도 결과가 같을 때 (지원하지 않는 언어 등) */
    hintImageNoRetry: '인식 영역을 다시 지정하거나,\u2028저장할 표현을 직접 입력할 수 있어요',
    hintNoRetry: '저장할 표현이 있으면 직접 입력할 수 있어요',
    /** 직접 입력한 표현 빼기 — 화면 읽기 */
    remove: (expression: string) => `${expression} 빼기`,
    addManual: '+ 직접 입력',
  },

  /** 5-4 직접 입력 시트 (ManualSheet) */
  manual: {
    title: '직접 입력',
    expressionPlaceholder: '저장할 표현',
    meaningPlaceholder: '뜻 (예: 역할)',
    defining: '뜻을 찾고 있어요…',
    /** hasSentence: 원문에 나온 표현이면 그 문장도 저장된다는 말을 붙임 */
    defined: (hasSentence: boolean) => `뜻을 채웠어요 · 고칠 수 있어요${hasSentence ? ' (나온 문장도 같이 저장돼요)' : ''}`,
    /** 입력한 표현의 오타를 고쳤을 때 defined 앞에 붙임 */
    corrected: '오타를 바로잡았어요.',
    notDefined: (hasSentence: boolean) =>
      `뜻을 찾지 못했어요. 뜻을 적어 주세요.${hasSentence ? ' (나온 문장도 같이 저장돼요)' : ''}`,
    prompt: '후보에 없는 표현을 적어 주세요',
    /** 표현을 찾지 못해 후보가 없을 때 */
    promptNoCandidates: '저장할 표현을 적어 주세요',
  },

  /** F7 저장 뒤 중복 안내 (DuplicateDialog) */
  duplicate: {
    resaved: '이미 저장된 표현이에요',
    newSense: '새 뜻이 추가됐어요',
    showPast: '지난 문맥 보기',
    hidePast: '지난 문맥 접기',
    noPast: '지난 문맥이 없어요',
  },

  /** 원문 카드 (SourceCard) */
  source: {
    /** 스크린샷 누르면 확대 — 화면 읽기 */
    zoom: '사진 크게 보기',
    recrop: '인식 영역 다시 지정',
  },

  /** 스크린샷 확대·자르기 (ImageTools) */
  image: {
    /** 확대 화면 — 화면 읽기 */
    zoomLabel: '사진 (두 손가락으로 확대)',
    cropTitle: '인식할 영역을 골라 주세요',
    cropHint: '모서리로 크기 조절, 가운데로 이동',
    /** 자른 영역으로 다시 분석 */
    recognize: '다시 인식',
    /** 자르기 영역 — 화면 읽기 */
    cropArea: '인식할 영역',
  },
};
