// 기본 덱 — 언어·레벨마다 주제 덱 4개, 30개 이상씩 (deck_cards). 추가하면 내 표현으로 복사된다 (add_deck RPC)
import { libraryChanged } from './library-changes';
import { supabase } from './supabase';

/** 한 번에 추가하는 수 (add_deck의 limit) */
export const DECK_SIZE = 30;

/** 관심사 주제. 순서는 서버(add_deck)가 섞는 순서와 같다. 이름은 t.tags.names */
export const TOPICS = ['daily', 'travel', 'work', 'media'] as const;
export type Topic = (typeof TOPICS)[number];

export interface TopicDeck {
  topic: Topic;
  total: number;
  /** 이미 내 목록에 있는 표현 수 */
  have: number;
}

/** 한 레벨의 덱 4개 */
export async function fetchTopicDecks(lang: string, level: string): Promise<TopicDeck[]> {
  const { data, error } = await supabase.rpc('list_topic_decks', { p_lang: lang, p_level: level });
  if (error) throw error;
  return (data ?? []) as TopicDeck[];
}

/**
 * 새로 넣은 표현 수를 돌려준다. 이미 있는 표현은 건너뜀.
 * 고른 주제들을 번갈아 30개. topics가 비면 모든 주제에서
 * skipOwned: 아직 없는 표현으로만 30개까지 채운다 (기본 덱 화면). 온보딩은 다시 불러도 늘지 않게 끈다
 */
export async function addDeck(lang: string, level: string, topics: Topic[] = [], skipOwned = false): Promise<number> {
  const { data, error } = await supabase.rpc('add_deck', { p_lang: lang, p_level: level, p_topics: topics, p_skip_owned: skipOwned });
  if (error) throw error;
  libraryChanged({ added: true });
  return data as number;
}
