// 학습 언어·레벨·품사·문법 이름
export const lang = {
  /** 학습 언어 이름 (profile.LANGUAGES) */
  names: { en: '영어', es: '스페인어', fr: '프랑스어', ja: '일본어', zh: '중국어' } as Record<string, string>,

  /** 레벨 (profile.LEVELS) — DB는 CEFR 코드 그대로, 화면은 4단계 */
  levels: {
    A1: { label: '입문', sub: '인사와 짧은 자기소개를 할 수 있어요' },
    A2: { label: '초급', sub: '주문이나 길 묻기 같은 간단한 회화를 할 수 있어요' },
    B1: { label: '중급', sub: '일상 대화를 이어가고, 쉬운 글과 영상을 이해할 수 있어요' },
    B2: { label: '고급', sub: '뉴스나 드라마를 대부분 이해할 수 있어요' },
  } as Record<string, { label: string; sub: string }>,
  levelUnknown: { label: '잘 모르겠어요', sub: '입문부터 시작하고, 학습 결과를 보고 난이도를 맞춰가요' },
  /** C1·C2도 화면에는 '고급' */
  levelAdvanced: '고급',

  /** 품사 (analyze가 영어 코드를 줌) */
  pos: {
    noun: '명사',
    verb: '동사',
    adjective: '형용사',
    adverb: '부사',
    pronoun: '대명사',
    preposition: '전치사',
    conjunction: '접속사',
    interjection: '감탄사',
    phrase: '어구',
    idiom: '숙어',
    expression: '표현',
  } as Record<string, string>,

  /** 문법 (lib/grammar.ts) */
  gender: { m: '남성', f: '여성', n: '중성' } as Record<string, string>,
  genderShort: { m: '남', f: '여', n: '중' } as Record<string, string>,
  verbClass: { godan: '5단', ichidan: '1단', irregular: '불규칙' } as Record<string, string>,
  adjClass: { i: 'い형용사', na: 'な형용사' } as Record<string, string>,
  plural: (w: string) => `복수 ${w}`,
  measureWord: (w: string) => `양사 ${w}`,

  /** 레벨을 앱이 자동으로 바꿨을 때 (level-notice) */
  levelChanged: (name: string, from: string, to: string) =>
    `${name} 난이도를 ${from} → ${to}으로 변경했어요.\n설정에서 바꿀 수 있어요.`,
};
