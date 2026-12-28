// 여러 화면이 같이 쓰는 말. 한 화면에서만 쓰면 그 화면 영역에 둔다
export const common = {
  cancel: '취소',
  delete: '삭제',
  next: '다음',
  confirm: '확인',
  close: '닫기',
  back: '뒤로',
  edit: '편집',
  save: '저장',
  add: '추가',
  undo: '되돌리기',
  send: '보내기',
  resend: '다시 보내기',
  retry: '다시 시도',
  sent: '보냈어요',
  saved: '저장했어요',
  loading: '불러오는 중',
  readOnly: '수정 불가',
  noContext: '(문맥 없음)',
  editYourself: '직접 고치기',
  /** 3개 */
  count: (n: number) => `${n}개`,
  /** 글자 수 넘침 — 뒤에 'N/300'이 붙음 */
  over: (n: number) => `+${n} 초과 · `,
  /** 10문제 */
  questions: (n: number) => `${n}문제`,
  quizSize: '하루 문제 개수',

  /** 끌어서 순서 바꾸기 (DragList) — 화면 읽기 */
  reorder: (label: string) => `${label} 순서`,
  position: (index: number, count: number) => `${count}개 중 ${index}번째`,
  /** 화면 읽기가 읽는 상태 (lib/a11y.ts) */
  a11y: {
    checked: '선택됨',
    unchecked: '선택 안 됨',
    expanded: '펼쳐짐',
    collapsed: '접힘',
    busy: '기다리는 중',
  },
};
