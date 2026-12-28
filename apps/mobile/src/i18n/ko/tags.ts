// 태그 — 저장 목록 필터, 표현 상세, 설정의 태그 관리 (components/Tags.tsx)
export const tags = {
  /** 기본 태그 이름 (tags.key). 온보딩과 기본 덱의 주제 이름도 이것을 쓰지만, 덱 주제가 곧 태그는 아니다 */
  names: {
    daily: '회화',
    travel: '여행',
    work: '업무·학업',
    media: '콘텐츠·미디어',
    news: '뉴스·시사',
    slang: '슬랭·줄임말',
    /** 덱에서 온 표현에 자동으로만 붙는다 */
    deck: '기본 덱',
  } as Record<string, string>,

  /** 표현 상세 */
  add: '+ 태그',
  /** '+ 태그' 버튼의 화면 읽기 이름. 떼는 것도 되어서 */
  edit: '태그 편집',
  /** 표현이 여럿 놓인 화면에서 (검토) */
  editOf: (expression: string) => `${expression} 태그 편집`,
  /** 고르는 시트 */
  pickTitle: '태그',
  newName: '새 태그 만들기',

  /** 설정 */
  manage: '태그 관리',
  manageSub: '직접 만든 태그를 추가하고 고쳐요',
  manageHint: '태그를 누르면 이름을 바꾸거나 지울 수 있어요',
  manageEmpty: '아직 직접 만든 태그가 없어요',
  name: '태그 이름',
  existsBasic: '기본 태그에 같은 이름이 있어요.',
  removeTitle: (name: string) => `'${name}' 태그를 삭제할까요?`,
  removeBody: '태그만 지워지고 표현은 그대로 남아요.',

  errors: {
    tag_exists: '같은 이름의 태그가 있어요.',
    tag_not_found: '이미 지워진 태그예요.',
    tag_limit: '태그는 30개까지 만들 수 있어요.',
  } as Record<string, string>,
};
