// F9 저장 목록 — 표현 → 뜻 → 문맥. "N번 저장함" = 문맥을 캡처 단위로 묶은 수
//   9-1 오른쪽 '내일·3일 후' = 뜻 카드 중 가장 빠른 다음 복습(cards.due)
import { t } from '@/i18n';

import { shownDue } from './due';
import { genderLabel, type Grammar } from './lang';
import { SenseExistsError } from './sense-save';
import { supabase } from './supabase';
import type { Tag } from './tags';

interface CardRow {
  due: string;
  reps: number;
  last_review: string | null;
}

interface SenseRow {
  id: string;
  meaning: string;
  grammar: Grammar | null;
  reading: string | null;
  pos: string | null;
  deleted_at: string | null;
  cards: CardRow | CardRow[] | null;
  contexts: { id: string; capture_id: string | null; sentence: string | null; saved_at: string }[] | null;
}

export interface LibraryExpression {
  id: string;
  text: string;
  base_form: string | null;
  created_at: string;
  updated_at: string;
  /** 붙은 태그 (lib/tags.ts) */
  tags: Tag[];
  senses: { id: string; meaning: string; grammar: Grammar | null; reading: string | null; pos: string | null }[];
  contexts: { id: string; capture_id: string | null; sentence: string | null; saved_at: string }[];
  nextDue: string | null;
}

export type SortKey = 'category' | 'due' | 'recent' | 'oldest' | 'most_saved';
export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'category', label: t.library.sorts.category },
  { key: 'due', label: t.library.sorts.due },
  { key: 'recent', label: t.library.sorts.recent },
  { key: 'oldest', label: t.library.sorts.oldest },
  { key: 'most_saved', label: t.library.sorts.most_saved },
];

function cardsOf(s: SenseRow) {
  if (!s.cards) return [];
  return Array.isArray(s.cards) ? s.cards : [s.cards];
}

// contexts는 senses 아래에서 가져온다 — contexts에는 expression_id가 없고 뜻을 거쳐 찾음
//   앱에서 표현 단위로 펼침. 이 select는 supabase/scripts/smoke-capture.sh의 '앱 select' 단계가 그대로 읽어 호출한다
export const LIST_COLUMNS =
  'id, text, base_form, created_at, updated_at, senses(id, meaning, grammar, reading, pos, deleted_at, cards(due, reps, last_review), contexts(id, capture_id, sentence, saved_at)), expression_tags(tags(id, key, name))';

/** 뜻별 문맥을 표현 단위로 — 최근 저장이 먼저. 지운 뜻의 문맥도 'N번 저장함'에 들어간다 */
function flattenContexts<C extends { saved_at: string }>(senses: { contexts: C[] | null }[]): C[] {
  return senses.flatMap((s) => s.contexts ?? []).sort((a, b) => b.saved_at.localeCompare(a.saved_at));
}

/** expression_tags 줄 → 태그. 기본 태그가 먼저 */
function tagsOf(rows: { tags: Tag }[]): Tag[] {
  return rows.map((r) => r.tags).sort((a, b) => Number(!a.key) - Number(!b.key));
}

function toLibrary(rows: unknown[]): LibraryExpression[] {
  return (rows as (Omit<LibraryExpression, 'senses' | 'contexts' | 'nextDue' | 'tags'> & {
    senses: SenseRow[];
    expression_tags: { tags: Tag }[];
  })[]).map(({ expression_tags, ...e }) => {
    const senses = e.senses.filter((s) => !s.deleted_at);
    const dues = senses.flatMap((s) => cardsOf(s).map((c) => shownDue(c.due, c.last_review))).sort();
    return {
      ...e,
      tags: tagsOf(expression_tags),
      senses: senses.map(({ id, meaning, grammar, reading, pos }) => ({ id, meaning, grammar, reading, pos })),
      contexts: flattenContexts(e.senses),
      nextDue: dues[0] ?? null,
    };
  });
}

export async function fetchLibrary(lang: string): Promise<LibraryExpression[]> {
  const { data, error } = await supabase
    .from('expressions')
    .select(LIST_COLUMNS)
    .eq('lang', lang)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return toLibrary(data ?? []);
}

export const RECENT_LIMIT = 5;

/** 홈 '최근 저장' 5개 + '전체 보기' */
export async function fetchRecent(lang: string, limit = RECENT_LIMIT): Promise<LibraryExpression[]> {
  const { data, error } = await supabase
    .from('expressions')
    .select(LIST_COLUMNS)
    .eq('lang', lang)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return toLibrary(data ?? []);
}

/** 'N번 저장함' — 한 캡처에서 뜻 여러 개를 저장하면 문맥 행이 뜻마다 생기므로 캡처 단위로 셈.
 *  캡처 없이 직접 넣은 문맥(9-4 뜻 추가 예문 등)은 각각 1번 */
export function savedCount(e: { contexts: { id: string; capture_id: string | null }[] }): number {
  return new Set(e.contexts.map((x) => x.capture_id ?? x.id)).size;
}

function isPhrase(e: LibraryExpression): boolean {
  return (e.base_form ?? e.text).trim().includes(' ') || e.senses.some((s) => s.pos === 'phrase' || s.pos === 'idiom');
}

export function sortLibrary(list: LibraryExpression[], key: SortKey): LibraryExpression[] {
  const copy = [...list];
  const name = (e: LibraryExpression) => e.base_form ?? e.text;
  switch (key) {
    case 'category': // 단어 먼저, 그다음 숙어·구 — 같은 묶음 안은 가나다순
      return copy.sort((a, b) => Number(isPhrase(a)) - Number(isPhrase(b)) || name(a).localeCompare(name(b)));
    case 'due':
      return copy.sort((a, b) => (a.nextDue ?? '9999').localeCompare(b.nextDue ?? '9999'));
    case 'oldest':
      return copy.sort((a, b) => a.created_at.localeCompare(b.created_at));
    case 'most_saved':
      return copy.sort((a, b) => savedCount(b) - savedCount(a) || b.updated_at.localeCompare(a.updated_at));
    default:
      return copy.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
}

/** 표현·뜻·문맥 모두 검색, 표현이 맞는 것이 맨 위 */
export function searchLibrary(list: LibraryExpression[], query: string): LibraryExpression[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  const score = (e: LibraryExpression) => {
    if (e.text.toLowerCase().includes(q) || (e.base_form ?? '').toLowerCase().includes(q)) return 0;
    if (e.senses.some((s) => s.meaning.toLowerCase().includes(q))) return 1;
    if (e.contexts.some((c) => (c.sentence ?? '').toLowerCase().includes(q))) return 2;
    return 3;
  };
  return list
    .map((e) => ({ e, s: score(e) }))
    .filter((x) => x.s < 3)
    .sort((a, b) => a.s - b.s)
    .map((x) => x.e);
}

/** '1. 역할 · 2. 종이' (뜻이 하나면 번호 없이) */
export function meaningsLine(senses: { meaning: string }[]): string {
  if (senses.length === 1) return senses[0].meaning;
  return senses.map((s, i) => `${i + 1}. ${s.meaning}`).join(' · ');
}

/** 다음 복습 날짜 → '오늘·내일·3일 후' */
export function dueLabel(iso: string | null, now = new Date()): string | null {
  if (!iso) return null;
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(new Date(iso)) - day(now)) / 86400000);
  if (diff <= 0) return t.time.today;
  if (diff === 1) return t.time.tomorrow;
  return t.time.daysLater(diff);
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

// 품사·성 표기 (analyze가 영어 품사 코드를 줌)
const POS = t.lang.pos;
/** '명사 · 여성' — 성은 grammar.gender */
export function posLabel(pos: string | null, grammar?: Grammar | null): string | null {
  const g = genderLabel(grammar);
  if (!pos) return g;
  const p = POS[pos.toLowerCase()] ?? pos;
  return g ? `${p} · ${g}` : p;
}

// ---------------------------------------------------------------------------
// 9-3 상세 · 9-4 편집
// ---------------------------------------------------------------------------
export interface DetailContext {
  id: string;
  sense_id: string;
  capture_id: string | null;
  sentence: string | null;
  translation: string | null;
  is_truncated: boolean;
  source: string;
  source_app: string | null;
  saved_at: string;
}
export interface DetailSense {
  id: string;
  meaning: string;
  grammar: Grammar | null;
  reading: string | null;
  tip: string | null;
  pos: string | null;
  cefr_level: string | null;
  created_by: string;
  due: string | null;
  reps: number;
}
export interface ExpressionDetail {
  id: string;
  text: string;
  base_form: string | null;
  kind: string | null;
  lang: string;
  created_at: string;
  tags: Tag[];
  senses: DetailSense[];
  contexts: DetailContext[];
}

// 목록과 같은 이유로 contexts는 senses 아래에서
export const DETAIL_COLUMNS =
  'id, text, base_form, kind, lang, created_at, ' +
  'senses(id, meaning, grammar, reading, tip, pos, cefr_level, created_by, created_at, deleted_at, cards(due, reps, last_review), ' +
  'contexts(id, sense_id, capture_id, sentence, translation, is_truncated, source, source_app, saved_at)), expression_tags(tags(id, key, name))';

export async function fetchExpression(id: string): Promise<ExpressionDetail | null> {
  const { data, error } = await supabase
    .from('expressions')
    .select(DETAIL_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { expression_tags, ...d } = data as unknown as Omit<ExpressionDetail, 'senses' | 'contexts' | 'tags'> & {
    expression_tags: { tags: Tag }[];
    senses: (Omit<SenseRow, 'contexts'> & {
      tip: string | null;
      cefr_level: string | null;
      created_by: string;
      created_at: string;
      contexts: DetailContext[] | null;
    })[];
  };
  return {
    ...d,
    tags: tagsOf(expression_tags),
    senses: d.senses
      .filter((s) => !s.deleted_at)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((s) => {
        const card = cardsOf(s)[0];
        return {
          id: s.id,
          meaning: s.meaning,
          grammar: s.grammar,
          reading: s.reading,
          tip: s.tip,
          pos: s.pos,
          cefr_level: s.cefr_level,
          created_by: s.created_by,
          due: card ? shownDue(card.due, card.last_review) : null,
          reps: card?.reps ?? 0,
        };
      }),
    contexts: flattenContexts(d.senses),
  };
}

/** 뜻 추가 — add_sense RPC 한 번에 뜻 + 카드 + 플래시카드 + (예문이 있으면) 문맥 (앱은 contexts에 직접 못 씀) */
export async function addSense(expressionId: string, meaning: string, example?: string): Promise<string> {
  const { data, error } = await supabase.rpc('add_sense', {
    p_expression_id: expressionId,
    p_meaning: meaning,
    p_example: example?.trim() || null,
  });
  if (error) throw error.message === 'sense_exists' ? new SenseExistsError(t.expression.addSense.exists(meaning)) : error;
  return data as string;
}

/** 9-4 편집: 뜻·팁 고치기. 앱이 쓸 수 있는 칸은 senses(meaning, tip, deleted_at)뿐 */
export async function updateSense(id: string, patch: { meaning?: string; tip?: string | null }) {
  const { error } = await supabase.from('senses').update(patch).eq('id', id);
  if (error) throw error;
}

/** 9-4 편집: 뜻 하나 지우기 (soft delete — 카드·문제는 퀴즈 조회에서 빠짐) */
export async function deleteSense(id: string) {
  const { error } = await supabase.from('senses').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

/** 추가하거나 고친 뜻의 문제 만들기 (/sense-items) — 예문 문제 + AI 문제. 기다리지 않음, 실패해도 플래시카드는 있음 */
export function requestSenseItems(senseId: string) {
  supabase.functions.invoke('sense-items', { body: { sense_id: senseId } }).catch(() => {});
}

/** 지운 뜻 되살리기 (편집 저장이 중간에 실패했을 때) */
export async function restoreSense(id: string) {
  const { error } = await supabase.from('senses').update({ deleted_at: null }).eq('id', id);
  if (error) throw error;
}

/** soft delete — 퀴즈 조회에서 빠진다 */
export async function deleteExpression(id: string) {
  const { error } = await supabase.from('expressions').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

/** 저장한 문장의 출처. Claude에서 저장했으면 그 앱 이름 */
export function sourceLabel(x: { source: string; source_app: string | null }): string {
  return (x.source === 'llm_import' && x.source_app) || (t.library.sources[x.source] ?? x.source);
}

/** 검토할 글의 출처. 텍스트 공유만 빼고, 보낸 앱을 알면 그 이름 */
export function captureSourceLabel(x: { source: string; source_app: string | null }): string {
  return x.source !== 'share_text' && x.source_app ? x.source_app : sourceLabel(x);
}
