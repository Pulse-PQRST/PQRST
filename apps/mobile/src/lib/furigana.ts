// 요미가나 (일본어 빈칸 문장·플래시카드 예문) — 서버가 문장을 만들 때 prompt.furigana에 같이 넣는다. 여기서는 고르고 켜기만
//   없는 문제(예전에 만든 문제, 저장 직후, 문장을 고친 뒤)에서는 버튼도 안 보인다. 켜짐 여부는 기기에 기억
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { type FuriganaPart, hasOtherKanji } from './cloze';
import type { QuizItem } from './quiz';
import { findExpression } from './text-match';

const KEY = 'quiz.furigana';
/** 문제마다 화면을 새로 그려도 깜빡이지 않게 앱을 켠 동안 기억 */
let remembered: boolean | null = null;

/** 플래시카드 예문: 저장 문맥이 있으면 그것, 없으면 저장 뒤 만든 AI 예문 */
export const flashcardSentence = (item: QuizItem): string | null => item.context ?? item.prompt.example ?? null;

/** 예문에서 문제 단어를 찾을 글자: 문장에 나온 형태, 모르면 기본형 */
export const flashcardWord = (item: QuizItem): string =>
  item.form && findExpression(flashcardSentence(item) ?? '', item.form) >= 0 ? item.form : item.expression;

/** 이 문제의 요미가나. 지금 문장의 것이 아니거나, 플래시카드에서 문제 단어 말고 한자가 없으면 null */
export function furiganaOf(item: QuizItem): FuriganaPart[] | null {
  const sentence = item.type === 'flashcard' ? flashcardSentence(item) : item.prompt.sentence;
  const parts = item.prompt.furigana;
  if (!parts || !sentence || parts.map((p) => p.text).join('') !== sentence) return null;
  return item.type === 'flashcard' && !hasOtherKanji(sentence, flashcardWord(item)) ? null : parts;
}

export function useFurigana(item: QuizItem) {
  const all = furiganaOf(item);
  const [on, setOn] = useState(remembered ?? false);
  useEffect(() => {
    if (remembered !== null) return;
    AsyncStorage.getItem(KEY)
      .then((v) => {
        // 읽는 사이에 눌렀으면 누른 값이 우선
        remembered ??= v === '1';
        setOn(remembered);
      })
      .catch(() => {});
  }, []);
  const toggle = (v: boolean) => {
    remembered = v;
    setOn(v);
    AsyncStorage.setItem(KEY, v ? '1' : '0').catch(() => {});
  };
  return { available: !!all, on, toggle, parts: on ? all : null };
}
