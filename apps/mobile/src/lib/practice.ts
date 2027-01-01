// 카드 연습에서 낼 카드 고르기 — 약한 카드를 더 자주 내는 랜덤. 복습 일정(FSRS)에는 반영하지 않는다
//   React Native를 import하지 않음 (practice.test.ts가 node로 바로 읽음). 받아 오기와 저장은 practice-cards.ts

/** 한 세트의 카드 수 */
export const PRACTICE_SIZE = 10;
/** 그중 약한 카드의 자리 */
const WEAK_SIZE = 5;
/** 이보다 오래 기억하면 익숙한 카드 (서버 card_is_familiar와 같은 7일) */
const FAMILIAR_DAYS = 7;

export interface PracticeCard {
  sense_id: string;
  /** FSRS 상태. 0이면 아직 한 번도 안 배운 카드 */
  state: number;
  stability: number;
}

/** 틀리면 stability가 떨어지므로 최근에 틀린 카드도 여기에 든다 */
const isWeak = (c: PracticeCard) => c.state !== 2 || c.stability < FAMILIAR_DAYS;

function shuffle<T>(list: T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * 한 세트를 고른다. 약한 카드 5장 + 익숙한 카드 5장, 모자라면 서로 채운다.
 * 그래도 모자라면 안 배운 카드, 그다음 known(이번 바퀴에 '알아요'를 누른 카드) 순서로 채운다.
 * known까지 꺼냈으면 한 바퀴를 다 돈 것이라, 돌려주는 known에서 이 카드들을 비운다
 */
export function pickPractice(
  pool: PracticeCard[],
  known: ReadonlySet<string>,
  random: () => number = Math.random,
): { ids: string[]; known: Set<string> } {
  const all = shuffle(pool, random);
  const left = all.filter((c) => !known.has(c.sense_id));
  const learned = left.filter((c) => c.state !== 0);
  const weak = learned.filter(isWeak);
  const familiar = learned.filter((c) => !isWeak(c));
  const passed = all.filter((c) => known.has(c.sense_id));

  const order = [
    ...weak.slice(0, WEAK_SIZE),
    ...familiar.slice(0, PRACTICE_SIZE - WEAK_SIZE),
    ...weak.slice(WEAK_SIZE),
    ...familiar.slice(PRACTICE_SIZE - WEAK_SIZE),
    ...left.filter((c) => c.state === 0),
    ...passed.filter((c) => c.state !== 0),
    ...passed.filter((c) => c.state === 0),
  ];
  const picked = order.slice(0, PRACTICE_SIZE);
  const wrapped = picked.some((c) => known.has(c.sense_id));
  const inPool = new Set(pool.map((c) => c.sense_id));
  return {
    ids: shuffle(picked, random).map((c) => c.sense_id),
    known: new Set(wrapped ? [...known].filter((id) => !inPool.has(id)) : known),
  };
}
