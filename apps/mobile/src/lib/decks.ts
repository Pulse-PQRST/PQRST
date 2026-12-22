// 기본 덱 — 언어·레벨별 표현 30개 (deck_cards). 추가하면 내 표현으로 복사된다 (add_deck RPC)
import { supabase } from './supabase';

export interface Deck {
  level: string;
  total: number;
  /** 이미 내 목록에 있는 표현 수 */
  have: number;
  /** 앞쪽 표현 몇 개 */
  preview: string[];
}

export async function fetchDecks(lang: string): Promise<Deck[]> {
  const { data, error } = await supabase.rpc('list_decks', { p_lang: lang });
  if (error) throw error;
  return (data ?? []) as Deck[];
}

/** 새로 넣은 표현 수를 돌려준다. 이미 있는 표현은 건너뜀 */
export async function addDeck(lang: string, level: string): Promise<number> {
  const { data, error } = await supabase.rpc('add_deck', { p_lang: lang, p_level: level });
  if (error) throw error;
  return data as number;
}
