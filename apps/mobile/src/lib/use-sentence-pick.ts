import { useState } from 'react';

import { initialPicks, pickedTextOf, type SharePlan } from './share-text';
import { charCount, TEXT_MAX_CHARS } from './text-limit';

/** 공유 받은 글에서 보낼 문장 고르기 (모양은 iPhone 시트와 Android 화면이 따로 그린다) */
export function useSentencePick(plan: SharePlan) {
  const [picked, setPicked] = useState(() => initialPicks(plan));
  const text = pickedTextOf(plan, picked);
  const count = charCount(text);
  return {
    picked,
    toggle: (i: number) => setPicked((p) => p.map((x, k) => (k === i ? !x : x))),
    text,
    count,
    over: count > TEXT_MAX_CHARS,
  };
}
