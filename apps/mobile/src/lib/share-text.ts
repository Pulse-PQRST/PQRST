// 공유로 받은 글을 어떻게 보낼지 — iPhone 공유 시트(targets/share)와 Android 공유 화면(app/share.tsx)이 같이 쓰는 규칙
//   1문장이고 300자 이하 → 바로 보냄 / 2문장 이상이거나 300자 초과 → 문장 고르기 (300자 이하면 전체를 고른 채로 시작)
import { joinSentences, needsSelection, splitSentences } from './sentences.ts';
import { charCount, TEXT_MAX_CHARS } from './text-limit.ts';

export interface SharePlan {
  /** 출처 링크를 뗀 글. 링크뿐이었으면 빈 문자열 */
  text: string;
  /** 300자를 넘는지 */
  over: boolean;
  /** 문장 고르기를 보여 줄지 */
  select: boolean;
  /** 고를 문장. select가 아니면 빈 목록 */
  sentences: string[];
}

export function planShareText(text: string): SharePlan {
  const select = !!text && needsSelection(text, TEXT_MAX_CHARS);
  return { text, over: charCount(text) > TEXT_MAX_CHARS, select, sentences: select ? splitSentences(text) : [] };
}

export const initialPicks = (plan: SharePlan): boolean[] => plan.sentences.map(() => !plan.over);

export const pickedTextOf = (plan: SharePlan, picked: boolean[]): string =>
  joinSentences(plan.sentences.filter((_, i) => picked[i]));

/** share_selection 이벤트에 남기는 값 */
export const selectionProps = (picked: boolean[], chars: number, edited: boolean) => ({
  sentences_total: picked.length,
  sentences_selected: picked.filter(Boolean).length,
  chars,
  edited,
});
