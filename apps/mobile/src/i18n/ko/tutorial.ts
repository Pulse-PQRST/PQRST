// 온보딩 뒤 튜토리얼 (components/onboarding/Tutorial.tsx) — 가짜 화면을 눌러 보며 검토 → 저장 → 학습(카드, 빈칸) → 저장 목록을 익힌다
export const tutorial = {
  /** 첫 화면 — 인사가 위로 넘어가고, 해 볼지 고른다 */
  intro: { hello: '안녕하세요!', title: '사용법을 알아볼까요?', yes: '네' },
  title: '사용법',
  skip: '건너뛰기',
  done: '알겠어요',
  /** 장면마다 위쪽 안내 */
  steps: {
    inbox: { title: '공유한 문장은\u2028여기에 모여요', sub: '‘검토할 표현’을 눌러 보세요' },
    pick: { title: '외우고 싶은 표현을\u2028고르세요', sub: '더 고르거나 빼고, 저장을 눌러 보세요' },
    start: { title: '저장하면 바로\u2028문제가 생겨요', sub: '‘학습 시작’을 눌러 보세요' },
    front: { title: '뜻을 먼저\u2028떠올려 보세요', sub: '떠올렸으면 ‘뜻 보기’를 눌러 보세요' },
    back: { title: '얼마나 기억났는지\u2028골라 주세요', sub: '고른 것에 맞춰 다음 복습 날짜가 정해져요' },
    cloze: { title: '빈칸도 채워 보세요', sub: (word: string) => `방금 본 표현 ‘${word}’ 그대로 써 보세요` },
    library: { title: '저장한 표현은\u2028모두 여기 모여 있어요', sub: '‘저장 목록’ 탭에서 언제든 다시 찾아볼 수 있어요' },
  },
  /** 첫 학습 언어의 예시. 문제는 word로 내고, pick은 표현 고르기의 문장과 word 말고 더 고를 표현 */
  samples: {
    en: {
      word: 'catch up',
      sentence: 'Let’s catch up this weekend.',
      meaning: '밀린 이야기를 나누다',
      translation: '이번 주말에 밀린 이야기 하자.',
      pick: {
        sentence: 'Sounds good, let’s catch up this weekend and grab a bite.',
        more: [
          { word: 'grab a bite', meaning: '간단히 먹다' },
          { word: 'sounds good', meaning: '좋아요 (제안에 답할 때)' },
        ],
      },
    },
    es: {
      word: 'papel',
      sentence: 'Su papel es muy importante.',
      meaning: '역할',
      translation: '그의 역할은 매우 중요하다.',
      pick: {
        sentence: 'Su papel en el equipo es muy importante.',
        more: [
          { word: 'equipo', meaning: '팀' },
          { word: 'importante', meaning: '중요한' },
        ],
      },
    },
    fr: {
      word: 'papier',
      sentence: 'J’ai besoin de papier.',
      meaning: '종이',
      translation: '나는 종이가 필요하다.',
      pick: {
        sentence: 'J’ai besoin de papier et d’un stylo.',
        more: [
          { word: 'stylo', meaning: '펜' },
          { word: 'besoin', meaning: '필요' },
        ],
      },
    },
    ja: {
      word: '約束',
      sentence: '友達と約束があります。',
      meaning: '약속',
      translation: '친구와 약속이 있습니다.',
      pick: {
        sentence: '友達と約束があるので、駅で待っています。',
        more: [
          { word: '友達', meaning: '친구' },
          { word: '駅', meaning: '역' },
        ],
      },
    },
    zh: {
      word: '机会',
      sentence: '这是一个好机会。',
      meaning: '기회',
      translation: '이것은 좋은 기회다.',
      pick: {
        sentence: '这是一个好机会，朋友们一起努力吧。',
        more: [
          { word: '朋友', meaning: '친구' },
          { word: '努力', meaning: '노력하다' },
        ],
      },
    },
  } as Record<string, Sample>,
};

interface Expression {
  word: string;
  meaning: string;
}
interface Sample extends Expression {
  sentence: string;
  translation: string;
  pick: { sentence: string; more: Expression[] };
}
