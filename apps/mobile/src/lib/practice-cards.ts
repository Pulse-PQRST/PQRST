// 카드 연습 — 낼 카드를 고를 목록과 고른 카드의 내용을 받는다. 채점과 기록은 없다 (review_logs, FSRS, 연속학습 모두 그대로)
import AsyncStorage from '@react-native-async-storage/async-storage';

import { localDate } from './dates';
import type { Grammar } from './grammar';
import type { PracticeCard } from './practice';
import type { QuizItem } from './quiz';
import { supabase } from './supabase';
import { type ContextCloze, type ContextForm, flashcardSentence, formIn, shownForm } from './text-match';

/** 서버는 한 응답에 1000줄까지만 준다 */
const PAGE = 1000;

/** 뜻마다 카드는 1장이지만, 관계에 따라 배열로도 온다 */
const one = <T,>(x: T | T[] | null): T | null => (Array.isArray(x) ? (x[0] ?? null) : x);

// smoke-capture.sh가 두 문자열을 그대로 읽어 불러 본다. 변수를 끼워 넣지 않는다
export const POOL_COLUMNS =
  'id, cards!inner(state, stability), expressions!inner(lang, deleted_at, expression_tags(tag_id))';
export const CARD_COLUMNS =
  'id, meaning, grammar, reading, tip, expressions!inner(text, base_form), cards(id, state), ' +
  'contexts(sentence, translation, saved_at, quiz_items(model_answer, blank:prompt->>sentence), captures(candidates(expression, base_form))), ' +
  'quiz_items(type, status, prompt, model_answer)';

/** 이 언어에서 연습할 수 있는 카드 전부. tag가 있으면 그 태그가 붙은 표현만 */
export async function fetchPracticePool(lang: string, tag: string | null): Promise<PracticeCard[]> {
  const pool = new Map<string, PracticeCard>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('senses')
      .select(POOL_COLUMNS)
      .is('deleted_at', null)
      .eq('expressions.lang', lang)
      .is('expressions.deleted_at', null)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data ?? []) as unknown as {
      id: string;
      cards: Omit<PracticeCard, 'sense_id'> | Omit<PracticeCard, 'sense_id'>[];
      expressions: { expression_tags: { tag_id: string }[] };
    }[];
    for (const r of rows) {
      const card = one(r.cards);
      if (card && (!tag || r.expressions.expression_tags.some((x) => x.tag_id === tag))) pool.set(r.id, { sense_id: r.id, ...card });
    }
    if (rows.length < PAGE) return [...pool.values()];
  }
}

interface CardRow {
  id: string;
  meaning: string;
  grammar: Grammar | null;
  reading: string | null;
  tip: string | null;
  expressions: { text: string; base_form: string | null };
  cards: { id: string; state: number } | { id: string; state: number }[] | null;
  contexts: (ContextForm & { translation: string | null; saved_at: string })[];
  quiz_items: { type: string; status: string; prompt: QuizItem['prompt']; model_answer: string | null }[];
}

/** 고른 카드를 퀴즈의 플래시카드와 같은 모양으로, 받은 순서대로 (서버 quiz_cards와 같은 규칙). 그사이 지운 뜻은 빠진다 */
export async function fetchPracticeCards(senseIds: string[]): Promise<QuizItem[]> {
  if (!senseIds.length) return [];
  const { data, error } = await supabase
    .from('senses')
    .select(CARD_COLUMNS)
    .in('id', senseIds)
    .is('deleted_at', null);
  if (error) throw error;
  const rows = new Map((data as unknown as CardRow[]).map((r) => [r.id, r]));
  return senseIds.flatMap((id) => {
    const row = rows.get(id);
    return row ? [toItem(row)] : [];
  });
}

function toItem(row: CardRow): QuizItem {
  const card = one(row.cards);
  const { text, base_form } = row.expressions;
  const expression = base_form ?? text;
  const prompt = row.quiz_items.find((q) => q.type === 'flashcard' && q.status === 'ready')?.prompt ?? {};
  const context = row.contexts.filter((x) => x.sentence).sort((a, b) => b.saved_at.localeCompare(a.saved_at))[0];
  const shown = flashcardSentence({ expression, context: context?.sentence ?? null, prompt });
  const clozes: ContextCloze[] = row.quiz_items
    .filter((q) => q.type.startsWith('cloze'))
    .map((q) => ({ model_answer: q.model_answer, blank: q.prompt.sentence ?? null }));
  return {
    quiz_item_id: row.id, // 채점하지 않으므로 세트 안에서 카드를 구별하는 데만 쓴다. 문제 행이 없어도 연습할 수 있다
    card_id: card?.id ?? row.id,
    sense_id: row.id,
    type: 'flashcard',
    prompt,
    model_answer: null,
    expression,
    meaning: row.meaning,
    grammar: row.grammar,
    article: row.grammar?.article ?? null,
    reading: row.reading,
    tip: row.tip,
    context: context?.sentence ?? null,
    context_translation: context?.translation ?? null,
    form: formIn(shown, clozes) ?? (context && shown === context.sentence ? shownForm(context, expression, text) : null),
    card_state: card?.state ?? 0,
  };
}

// 이번 바퀴에 '알아요'를 누른 뜻. 기기에만 두고 날이 바뀌면 비운다
const KEY = 'practice.known';

export async function loadKnown(): Promise<Set<string>> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') as { day: string; ids: string[] } | null;
    return new Set(saved?.day === localDate() ? saved.ids : []);
  } catch {
    return new Set();
  }
}

export const saveKnown = (known: ReadonlySet<string>) =>
  AsyncStorage.setItem(KEY, JSON.stringify({ day: localDate(), ids: [...known] })).catch(() => {});

export const forgetKnown = () => AsyncStorage.removeItem(KEY);
