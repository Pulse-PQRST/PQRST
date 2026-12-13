// F9 저장 목록 — 표현 → 뜻 → 문맥 (schema.md D1). "N번 저장함" = 문맥을 캡처 단위로 묶은 수 (D4, plan.md §12-A #23)
//   9-1 오른쪽 '내일·3일 후' = 뜻 카드 중 가장 빠른 다음 복습(cards.due)
import { supabase } from './supabase';

interface SenseRow {
  id: string;
  meaning: string;
  article: string | null;
  pos: string | null;
  deleted_at: string | null;
  cards: { due: string; reps: number } | { due: string; reps: number }[] | null;
  contexts: { id: string; capture_id: string | null; sentence: string | null; saved_at: string }[] | null;
}

export interface LibraryExpression {
  id: string;
  text: string;
  base_form: string | null;
  created_at: string;
  updated_at: string;
  senses: { id: string; meaning: string; article: string | null; pos: string | null }[];
  contexts: { id: string; capture_id: string | null; sentence: string | null; saved_at: string }[];
  nextDue: string | null;
}

export type SortKey = 'category' | 'due' | 'recent' | 'oldest' | 'most_saved';
export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'category', label: '카테고리' },
  { key: 'due', label: '복습 예정일순' },
  { key: 'recent', label: '최근 추가순' },
  { key: 'oldest', label: '오래된순' },
  { key: 'most_saved', label: '다시 본 순' },
];

function cardsOf(s: SenseRow) {
  if (!s.cards) return [];
  return Array.isArray(s.cards) ? s.cards : [s.cards];
}

// contexts는 senses 아래에서 가져온다 — contexts → expressions로 바로 가는 FK가 없어서(senses 복합 FK만)
//   expressions(…, contexts(…))는 PostgREST가 400을 준다 (plan.md §12-A #4). 앱에서 표현 단위로 펼침
//   이 select를 바꾸면 supabase/scripts/smoke-capture.sh의 '앱 select' 단계도 같이 바꾼다
export const LIST_COLUMNS =
  'id, text, base_form, created_at, updated_at, senses(id, meaning, article, pos, deleted_at, cards(due, reps), contexts(id, capture_id, sentence, saved_at))';

/** 뜻별 문맥을 표현 단위로 — 최근 저장이 먼저. 지운 뜻의 문맥도 'N번 저장함'에 들어간다(지금까지와 같음) */
function flattenContexts<C extends { saved_at: string }>(senses: { contexts: C[] | null }[]): C[] {
  return senses.flatMap((s) => s.contexts ?? []).sort((a, b) => b.saved_at.localeCompare(a.saved_at));
}

function toLibrary(rows: unknown[]): LibraryExpression[] {
  return (rows as (Omit<LibraryExpression, 'senses' | 'contexts' | 'nextDue'> & { senses: SenseRow[] })[]).map((e) => {
    const senses = e.senses.filter((s) => !s.deleted_at);
    const dues = senses.flatMap((s) => cardsOf(s).map((c) => c.due)).sort();
    return {
      ...e,
      senses: senses.map(({ id, meaning, article, pos }) => ({ id, meaning, article, pos })),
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

/** 홈 '최근 저장' 5개 + '전체 보기' (plan.md §12-A #11) */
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

export function isPhrase(e: LibraryExpression): boolean {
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
  if (diff <= 0) return '오늘';
  if (diff === 1) return '내일';
  return `${diff}일 후`;
}

export function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

// 품사·성 표기 (analyze가 영어 품사 코드를 줌)
const POS: Record<string, string> = {
  noun: '명사',
  verb: '동사',
  adjective: '형용사',
  adverb: '부사',
  pronoun: '대명사',
  preposition: '전치사',
  conjunction: '접속사',
  interjection: '감탄사',
  phrase: '구',
  idiom: '숙어',
  expression: '표현',
};
const GENDER: Record<string, string> = {
  el: '남성',
  la: '여성',
  los: '남성',
  las: '여성',
  le: '남성',
  der: '남성',
  die: '여성',
  das: '중성',
  il: '남성',
  lo: '남성',
};

export function posLabel(pos: string | null, article?: string | null): string | null {
  if (!pos) return null;
  const p = POS[pos.toLowerCase()] ?? pos;
  const g = article ? GENDER[article.toLowerCase()] : null;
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
  source: string;
  source_app: string | null;
  saved_at: string;
}
export interface DetailSense {
  id: string;
  meaning: string;
  article: string | null;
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
  lang: string;
  created_at: string;
  senses: DetailSense[];
  contexts: DetailContext[];
}

// 목록과 같은 이유로 contexts는 senses 아래에서 (plan.md §12-A #4)
export const DETAIL_COLUMNS =
  'id, text, base_form, lang, created_at, ' +
  'senses(id, meaning, article, pos, cefr_level, created_by, created_at, deleted_at, cards(due, reps), ' +
  'contexts(id, sense_id, capture_id, sentence, source, source_app, saved_at))';

export async function fetchExpression(id: string): Promise<ExpressionDetail | null> {
  const { data, error } = await supabase
    .from('expressions')
    .select(DETAIL_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const d = data as unknown as Omit<ExpressionDetail, 'senses' | 'contexts'> & {
    senses: (Omit<SenseRow, 'contexts'> & {
      cefr_level: string | null;
      created_by: string;
      created_at: string;
      contexts: DetailContext[] | null;
    })[];
  };
  return {
    ...d,
    senses: d.senses
      .filter((s) => !s.deleted_at)
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((s) => {
        const card = cardsOf(s)[0];
        return {
          id: s.id,
          meaning: s.meaning,
          article: s.article,
          pos: s.pos,
          cefr_level: s.cefr_level,
          created_by: s.created_by,
          due: card?.due ?? null,
          reps: card?.reps ?? 0,
        };
      }),
    contexts: flattenContexts(d.senses),
  };
}

/** 뜻 추가 (뜻 + 카드 + 플래시카드, add_sense RPC) + 예문이 있으면 문맥으로 */
export async function addSense(expressionId: string, meaning: string, example?: string): Promise<string> {
  const { data, error } = await supabase.rpc('add_sense', { p_expression_id: expressionId, p_meaning: meaning });
  if (error) throw error;
  const senseId = data as string;
  if (example?.trim()) {
    const { error: e2 } = await supabase
      .from('contexts')
      .insert({ sense_id: senseId, expression_id: expressionId, sentence: example.trim(), source: 'manual' });
    if (e2) throw e2;
  }
  return senseId;
}

export async function updateSenseMeaning(id: string, meaning: string) {
  const { error } = await supabase.from('senses').update({ meaning: meaning.trim() }).eq('id', id);
  if (error) throw error;
}

/** soft delete — 퀴즈 조회에서 빠진다 (schema.md §5) */
export async function deleteExpression(id: string) {
  const { error } = await supabase.from('expressions').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

export function sourceLabel(source: string, app?: string | null): string {
  switch (source) {
    case 'share_text':
      return '텍스트 공유';
    case 'share_image':
      return '스크린샷';
    case 'in_app_text':
      return '앱에서 입력';
    case 'in_app_image':
      return '앱에서 사진';
    case 'ask':
      return '물어보기';
    case 'llm_import':
      return app ?? 'AI 대화';
    case 'manual':
      return '직접 추가';
    default:
      return source;
  }
}
