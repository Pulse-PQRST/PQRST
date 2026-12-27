// 검토에서 표현 고치기 — /define이 찾은 것(없으면 적은 그대로)으로 후보를 바꾼다
import type { EditedWord } from '../../lib/review';
import { findExpression, fold } from '../../lib/text-match.ts';

import { setChecked } from './check.ts';
import type { Draft } from './model';

/** 화면에 보이는 이름. 저장하면 보이는 이름과 같게 기본형으로 */
export const nameOf = (d: Pick<Draft, 'expression' | 'baseForm'>): string => d.baseForm ?? d.expression;

/** 같은 표현의 다른 후보 */
export const sameDraft = (drafts: Draft[], word: string, except?: string): Draft | undefined =>
  drafts.find((d) => d.key !== except && [d.expression, d.baseForm ?? ''].some((x) => fold(x) === fold(word)));

/** 고친 표현이 이미 다른 후보로 있으면 그것을 고르고 이 줄은 뺀다 */
export const mergeInto = (drafts: Draft[], key: string, into: string): Draft[] =>
  drafts.filter((d) => d.key !== key).map((d) => (d.key === into ? setChecked(d, true) : d));

/**
 * 표현을 고친 후보. 앞 표현의 뜻·읽는 법·난이도는 맞지 않으므로 새로 찾은 뜻 하나만 남긴다
 *   found가 null이면(찾지 못함) 적힌 뜻만 남기고, 문장은 그 표현이 그대로 있을 때만 둔다
 *   source: 고치기 전 후보의 글자와 문장
 */
export function renameDraft(
  d: Draft,
  word: string,
  meaning: string,
  found: EditedWord | null,
  source: { expression: string; sentence: string | null },
): Draft {
  const inText = source.sentence && findExpression(source.sentence, word) >= 0 ? source.sentence : null;
  const sentence = found ? found.sentence : inText;
  const details = found?.details ?? null;
  return {
    ...d,
    checked: true,
    expanded: false,
    renamed: true,
    expression: found?.expression ?? word,
    baseForm: found?.base_form ?? null,
    pos: details?.pos ?? null,
    isEasy: false,
    // ''이면 서버가 후보의 문장을 대신 쓰지 않는다
    contextSentence: sentence ?? '',
    writtenAs: sentence && sentence !== source.sentence ? source.expression : null,
    senses: [
      {
        key: `${d.key}:edited`,
        meaning: found?.meaning ?? meaning,
        index: null,
        matched: null,
        inContext: true,
        checked: true,
        edited: true,
        cefr: details?.cefr ?? null,
        grammar: details?.grammar ?? null,
        reading: details?.reading ?? null,
        tip: details?.tip ?? null,
        details,
      },
    ],
  };
}
