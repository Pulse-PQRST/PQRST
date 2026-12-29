import type { Topic } from '@/lib/decks';
import { LANGUAGES } from '@/lib/languages';
import { DAILY_DEFAULT } from '@/lib/notify-plan';
import type { OnboardingResult } from '@/lib/onboarding';
import { QUIZ_DEFAULT } from '@/lib/prefs';

/** 온보딩에서 고른 것. 마지막 단계에서 저장할 때까지 화면 상태에만 둔다 */
export interface Answers {
  /** 고른 순서 */
  langs: string[];
  levels: Record<string, string>;
  /** 기본 덱을 뺀 언어. 기본은 모두 추가 */
  noDeck: string[];
  /** 언어별로 고른 주제. 토글을 껐다 켜거나 뒤로 갔다 와도 남는다 */
  topics: Record<string, Topic[]>;
  /** 아직 안 골랐으면 null. 미리 골라 두면 그대로 넘기는 사람이 많아서 직접 고르게 한다 */
  autoSave: boolean | null;
  /** 하루 문제 개수 */
  quizSize: number;
  dailyCount: number;
}

export const firstAnswers = (langs: string[]): Answers => ({
  langs,
  levels: {},
  noDeck: [],
  topics: {},
  autoSave: null,
  quizSize: QUIZ_DEFAULT,
  dailyCount: DAILY_DEFAULT,
});

/** 고른 순서가 아니라 목록 순서 — 첫 언어가 지금 언어 (홈 우상단에서 바꿀 수 있음, 설정에서 순서 바꿈) */
export const orderedLangs = (a: Answers): string[] => LANGUAGES.map((l) => l.code).filter((c) => a.langs.includes(c));

export function toResult(a: Answers, notify: boolean): OnboardingResult {
  const langs = orderedLangs(a);
  return {
    langs,
    levels: a.levels,
    deckLangs: langs.filter((x) => !a.noDeck.includes(x)),
    topics: a.topics,
    autoSave: a.autoSave === true,
    notify,
    quizSize: a.quizSize,
    dailyCount: a.dailyCount,
  };
}
