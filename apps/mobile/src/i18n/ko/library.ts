// 저장 목록 탭 (app/(tabs)/library.tsx · lib/library.ts)
export const library = {
  title: '저장 목록',
  searchPlaceholder: '표현 · 뜻 · 문맥 검색',
  sortLabel: (label: string) => `정렬: ${label}`,
  closeSortMenu: '정렬 메뉴 닫기',
  noMatch: '찾는 표현이 없어요',
  emptyTitle: '아직 저장한 표현이 없어요',
  emptyCaption: '다른 앱에서 공유하거나 기본 덱을 추가하면 여기에 모여요',

  sorts: {
    category: '카테고리',
    due: '복습 예정일순',
    recent: '최근 추가순',
    oldest: '오래된순',
    most_saved: '많이 저장한 순',
  },

  /** 표현을 어디서 저장했는지 (sourceLabel) */
  sources: {
    share_text: '텍스트 공유',
    share_image: '스크린샷',
    in_app_text: '앱에서 입력',
    in_app_image: '앱에서 사진',
    ask: '물어보기',
    llm_import: 'AI 대화',
    manual: '직접 추가',
    deck: '기본 덱',
  } as Record<string, string>,
};
