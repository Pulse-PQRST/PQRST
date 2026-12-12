// F9 저장 목록 — 표현 → 뜻 → 문맥 (schema.md D1). "N번 저장함" = contexts 수 (D4)
import { supabase } from './supabase';

export interface LibraryExpression {
  id: string;
  text: string;
  base_form: string | null;
  created_at: string;
  updated_at: string;
  senses: { id: string; meaning: string; article: string | null; pos: string | null; deleted_at: string | null }[];
  contexts: { count: number }[];
}

export type SortKey = 'recent' | 'most_saved' | 'alpha';
export const SORT_LABELS: Record<SortKey, string> = {
  recent: '최근 저장순',
  most_saved: '많이 저장한 순',
  alpha: '가나다순',
};

export async function fetchLibrary(lang: string): Promise<LibraryExpression[]> {
  const { data, error } = await supabase
    .from('expressions')
    .select(
      'id, text, base_form, created_at, updated_at, senses(id, meaning, article, pos, deleted_at), contexts(count)',
    )
    .eq('lang', lang)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data as unknown as LibraryExpression[]).map((e) => ({ ...e, senses: e.senses.filter((s) => !s.deleted_at) }));
}

export function savedCount(e: LibraryExpression): number {
  return e.contexts?.[0]?.count ?? 0;
}

export function sortLibrary(list: LibraryExpression[], key: SortKey): LibraryExpression[] {
  const copy = [...list];
  if (key === 'most_saved')
    copy.sort((a, b) => savedCount(b) - savedCount(a) || b.updated_at.localeCompare(a.updated_at));
  else if (key === 'alpha') copy.sort((a, b) => (a.base_form ?? a.text).localeCompare(b.base_form ?? b.text));
  else copy.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return copy;
}

export function isPhrase(e: LibraryExpression): boolean {
  return (e.base_form ?? e.text).trim().includes(' ') || e.senses.some((s) => s.pos === 'phrase' || s.pos === 'idiom');
}

export interface ExpressionDetail {
  id: string;
  text: string;
  base_form: string | null;
  lang: string;
  senses: {
    id: string;
    meaning: string;
    article: string | null;
    pos: string | null;
    cefr_level: string | null;
    created_by: string;
    deleted_at: string | null;
  }[];
  contexts: {
    id: string;
    sense_id: string;
    sentence: string | null;
    source: string;
    source_app: string | null;
    saved_at: string;
  }[];
}

export async function fetchExpression(id: string): Promise<ExpressionDetail | null> {
  const { data, error } = await supabase
    .from('expressions')
    .select(
      'id, text, base_form, lang, senses(id, meaning, article, pos, cefr_level, created_by, deleted_at), ' +
        'contexts(id, sense_id, sentence, source, source_app, saved_at)',
    )
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const d = data as unknown as ExpressionDetail;
  return {
    ...d,
    senses: d.senses.filter((s) => !s.deleted_at),
    contexts: [...d.contexts].sort((a, b) => b.saved_at.localeCompare(a.saved_at)),
  };
}

/** 9-4 뜻 직접 추가 (뜻 + 카드 + 플래시카드) */
export async function addSense(expressionId: string, meaning: string): Promise<string> {
  const { data, error } = await supabase.rpc('add_sense', { p_expression_id: expressionId, p_meaning: meaning });
  if (error) throw error;
  return data as string;
}

/** soft delete — 퀴즈 조회에서 빠진다 (schema.md §5) */
export async function deleteExpression(id: string) {
  const { error } = await supabase.from('expressions').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export async function deleteSense(id: string) {
  const { error } = await supabase.from('senses').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}
