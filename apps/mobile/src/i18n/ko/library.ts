// 저장 목록 탭 (app/(tabs)/library.tsx · lib/library.ts)
export const library = {
  title: '저장 목록',
  searchPlaceholder: '표현 · 뜻 · 문맥 검색',
  sortLabel: (label: string) => `정렬: ${label}`,
  closeSortMenu: '정렬 메뉴 닫기',
  noMatch: '검색된 표현이 없어요',
  /** 고른 태그에는 없지만 다른 표현에서는 찾았을 때 */
  noMatchInTag: (tag: string) => `'${tag}' 태그에는 없어요`,
  foundOutsideTag: (n: number) => `다른 표현에서 ${n}개를 찾았어요.\n고른 태그를 다시 누르면 볼 수 있어요.`,
  emptyTitle: '저장한 표현이 없어요',
  emptyCaption: '다른 앱에서 공유하거나 기본 덱을 추가하면\u2028여기에 모여요.',

  sorts: {
    /** 단어 먼저, 그다음 숙어·구 */
    category: '단어/숙어',
    due: '복습 예정일순',
    recent: '최근 저장순',
    oldest: '오래된순',
    most_saved: '많이 저장한 순',
  },

  /** 표현을 어디서 저장했는지 (sourceLabel) */
  sources: {
    share_text: '텍스트 공유',
    share_image: '사진 공유',
    in_app_text: '텍스트 입력',
    in_app_image: '사진 입력',
    /** DB 값만 있고 이 출처로 저장하는 기능은 아직 없음 */
    ask: '물어보기',
    /** Claude 연결(MCP) — source_app이 있으면 그 이름이 대신 나옴 */
    llm_import: 'AI 대화',
    manual: '직접 추가',
    deck: '기본 덱',
  } as Record<string, string>,
};
