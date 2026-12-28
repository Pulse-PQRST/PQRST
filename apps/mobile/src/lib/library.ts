// F9 저장 목록 — 표현 → 뜻 → 문맥. "N번 저장함" = 문맥을 캡처 단위로 묶은 수
//   9-1 오른쪽 '내일·3일 후' = 뜻 카드 중 가장 빠른 다음 복습(cards.due)
import { t } from '@/i18n';

import { isNetworkError } from './connection';
import { localDate, shownDue, type TodayLog } from './dates';
import { genderLabel, type Grammar } from './grammar';
import { libraryChanged } from './library-changes';
import { sweepPhotos } from './purged-photos';
import { supabase } from './supabase';
import type { Tag } from './tags';
import { type ContextForm, dots, searchRank, typingRank } from './text-match';
import { UserError } from './user-error';

interface CardRow {
  due: string;
  reps: number;
  /** 오늘 채점한 것만 (TODAY_LOGS로 거른다) */
  review_logs: TodayLog[];
}

interface SenseRow {
  id: string;
  meaning: string;
  grammar: Grammar | null;
  reading: string | null;
  pos: string | null;
  created_at: string;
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
  'id, text, base_form, created_at, updated_at, senses(id, meaning, grammar, reading, pos, created_at, deleted_at, cards(due, reps, review_logs(rating, judged_by, quiz_sessions!inner(mode))), contexts(id, capture_id, sentence, saved_at)), expression_tags(tags(id, key, name, position, created_at))';

/** 카드 아래 채점 기록을 오늘 것만 남기는 필터의 칸 (값은 localDate()) */
const TODAY_LOGS = 'senses.cards.review_logs.quiz_sessions.local_date';

/** 뜻별 문맥을 표현 단위로 — 최근 저장이 먼저. 지운 뜻의 문맥도 'N번 저장함'에 들어간다 */
function flattenContexts<C extends { saved_at: string }>(senses: { contexts: C[] | null }[]): C[] {
  return senses.flatMap((s) => s.contexts ?? []).sort((a, b) => b.saved_at.localeCompare(a.saved_at));
}

/** 지우지 않은 뜻을 만든 순서로. DB는 순서를 정해 주지 않아 뜻을 고치면 뒤로 간다. 목록과 상세의 번호가 같아야 한다 */
function sensesOf<S extends { id: string; created_at: string; deleted_at: string | null }>(senses: S[]): S[] {
  return senses.filter((s) => !s.deleted_at).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

type TagRow = { tags: Tag & { position: number | null; created_at: string } };

/** expression_tags 줄 → 태그. 고르는 시트와 같은 순서(fetchTags). DB는 순서를 정해 주지 않아 태그를 고치면 자리가 바뀐다 */
function tagsOf(rows: TagRow[]): Tag[] {
  return rows
    .map((r) => r.tags)
    .sort((a, b) => (a.position ?? 99) - (b.position ?? 99) || a.created_at.localeCompare(b.created_at))
    .map(({ id, key, name }) => ({ id, key, name }));
}

function toLibrary(rows: unknown[]): LibraryExpression[] {
  return (rows as (Omit<LibraryExpression, 'senses' | 'contexts' | 'nextDue' | 'tags'> & {
    senses: SenseRow[];
    expression_tags: TagRow[];
  })[]).map(({ expression_tags, ...e }) => {
    const senses = sensesOf(e.senses);
    const dues = senses.flatMap((s) => cardsOf(s).map((c) => shownDue(c.due, c.review_logs))).sort();
    return {
      ...e,
      tags: tagsOf(expression_tags),
      senses: senses.map(({ id, meaning, grammar, reading, pos }) => ({ id, meaning, grammar, reading, pos })),
      contexts: flattenContexts(e.senses),
      nextDue: dues[0] ?? null,
    };
  });
}

/** 한 번에 받는 표현 수. 서버는 한 응답에 1000줄까지만 준다 */
const PAGE = 500;

/** 이 언어의 표현 전부. 개수·검색·정렬을 앱에서 하므로 일부만 받으면 저장한 것이 없는 것처럼 보인다 */
export async function fetchLibrary(lang: string): Promise<LibraryExpression[]> {
  const rows = new Map<string, LibraryExpression>(); // 받는 사이 새로 저장하면 뒤로 밀린 줄이 두 번 온다
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('expressions')
      .select(LIST_COLUMNS)
      .eq(TODAY_LOGS, localDate())
      .eq('lang', lang)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .order('id') // 한꺼번에 저장한 것은 시각이 같다. 부를 때마다 순서가 바뀌지 않게
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const e of toLibrary(data ?? [])) rows.set(e.id, e);
    if ((data ?? []).length < PAGE) return [...rows.values()];
  }
}

export const RECENT_LIMIT = 5;

/** 홈 '최근 저장' 5개 + '전체 보기' */
export async function fetchRecent(lang: string, limit = RECENT_LIMIT): Promise<LibraryExpression[]> {
  const { data, error } = await supabase
    .from('expressions')
    .select(LIST_COLUMNS)
    .eq(TODAY_LOGS, localDate())
    .eq('lang', lang)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .order('id')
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

/** 표현(읽는 법 포함)·뜻·문맥 모두 검색. 표현, 뜻, 문맥 순서로 놓고, 그 안에서는 검색어와 똑같은 것이 위 */
export function searchLibrary(list: LibraryExpression[], query: string): LibraryExpression[] {
  if (!query.trim()) return list;
  const found = rankedBy(list, (x) => searchRank(x, query));
  // 치는 도중의 글자(먹ㄷ)에 맞는 것이 없다고 목록을 비우면, 다 칠 때까지 '없어요'가 번쩍인다
  return found.length ? found : rankedBy(list, (x) => typingRank(x, query));
}

function rankedBy(list: LibraryExpression[], rank: (x: string | null) => number | null): LibraryExpression[] {
  /** 여러 글 가운데 가장 잘 맞는 정도 (0~2). 하나도 안 맞으면 3 */
  const best = (xs: (string | null)[]) => Math.min(3, ...xs.map((x) => rank(x) ?? 3));
  const score = (e: LibraryExpression) => {
    const tiers = [
      [e.text, e.base_form, ...e.senses.map((s) => s.reading)],
      e.senses.map((s) => s.meaning),
      e.contexts.map((c) => c.sentence),
    ];
    for (const [i, xs] of tiers.entries()) {
      const b = best(xs);
      if (b < 3) return i * 3 + b;
    }
    return null;
  };
  return list
    .flatMap((e) => {
      const s = score(e);
      return s === null ? [] : [{ e, s }];
    })
    .sort((a, b) => a.s - b.s)
    .map((x) => x.e);
}

/** '1. 역할 · 2. 종이' (뜻이 하나면 번호 없이) */
export function meaningsLine(senses: { meaning: string }[]): string {
  if (senses.length === 1) return senses[0].meaning;
  return dots(senses.map((s, i) => `${i + 1}. ${s.meaning}`));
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
export interface DetailContext extends ContextForm {
  id: string;
  sense_id: string;
  capture_id: string | null;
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
//   smoke-capture.sh가 이 문자열을 그대로 읽어 불러 본다. 변수를 끼워 넣지 않는다
export const DETAIL_COLUMNS =
  'id, text, base_form, kind, lang, created_at, ' +
  'senses(id, meaning, grammar, reading, tip, pos, cefr_level, created_by, created_at, deleted_at, cards(due, reps, review_logs(rating, judged_by, quiz_sessions!inner(mode))), ' +
  'contexts(id, sense_id, capture_id, sentence, translation, is_truncated, source, source_app, saved_at, ' +
  'quiz_items(model_answer, blank:prompt->>sentence), captures(candidates(expression, base_form)))), expression_tags(tags(id, key, name, position, created_at))';

export async function fetchExpression(id: string): Promise<ExpressionDetail | null> {
  const { data, error } = await supabase
    .from('expressions')
    .select(DETAIL_COLUMNS)
    .eq(TODAY_LOGS, localDate())
    .eq('id', id)
    .is('deleted_at', null) // 다른 기기에서 지운 표현은 내용이 비어 있다
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { expression_tags, ...d } = data as unknown as Omit<ExpressionDetail, 'senses' | 'contexts' | 'tags'> & {
    expression_tags: TagRow[];
    senses: (Omit<SenseRow, 'contexts'> & {
      tip: string | null;
      cefr_level: string | null;
      created_by: string;
      contexts: DetailContext[] | null;
    })[];
  };
  return {
    ...d,
    tags: tagsOf(expression_tags),
    senses: sensesOf(d.senses).map((s) => {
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
        due: card ? shownDue(card.due, card.review_logs) : null,
        reps: card?.reps ?? 0,
      };
    }),
    contexts: flattenContexts(d.senses),
  };
}

/** 보냈는데 답을 받지 못한 뜻. 서버에는 들어갔을 수 있다 */
const unsureSenses = new Set<string>();

/** 뜻 추가 — add_sense RPC 한 번에 뜻 + 카드 + 플래시카드 + (예문이 있으면) 문맥 (앱은 contexts에 직접 못 씀)
 *  replacing: 같이 지울 뜻. 이 뜻들과는 겹쳐도 된다 */
export async function addSense(expressionId: string, meaning: string, example?: string, replacing: string[] = []): Promise<string> {
  const key = JSON.stringify([expressionId, meaning, example]);
  const { data, error } = await supabase.rpc('add_sense', {
    p_expression_id: expressionId,
    p_meaning: meaning,
    p_example: example?.trim() || null,
    p_replacing: replacing,
  });
  if (isNetworkError(error)) unsureSenses.add(key);
  else if (unsureSenses.delete(key) && error?.message === 'sense_exists') {
    // 앞서 보낸 것이 이미 들어갔다 → 그 뜻으로 이어서 한다
    const { data: saved } = await supabase
      .from('senses')
      .select('id')
      .eq('expression_id', expressionId)
      .eq('meaning', meaning)
      .is('deleted_at', null)
      .limit(1);
    if (saved?.[0]) return saved[0].id as string;
  }
  if (error?.message === 'sense_exists') throw new UserError(t.expression.addSense.exists(meaning));
  if (error?.message === 'expression_not_found') throw new UserError(t.errors.notFound);
  if (error) throw error;
  return data as string;
}

/** 9-4 편집: 뜻·팁 고치기. 앱이 쓸 수 있는 칸은 senses(meaning, tip, deleted_at)뿐 */
export async function updateSense(id: string, patch: { meaning?: string; tip?: string | null }) {
  const { error } = await supabase.from('senses').update(patch).eq('id', id);
  if (error) throw error;
}

/** 9-4 편집: 뜻 하나 지우기. 뜻·예문·문제·답의 내용은 DB 트리거(senses_purge)가 바로 지운다. 되돌릴 수 없다 */
export async function deleteSense(id: string) {
  const { error } = await supabase.from('senses').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
  sweepPhotos();
}

/** 추가하거나 고친 뜻의 문제 만들기 (/sense-items) — 예문 문제 + AI 문제. 기다리지 않음, 실패해도 플래시카드는 있음 */
export function requestSenseItems(senseId: string) {
  supabase.functions.invoke('sense-items', { body: { sense_id: senseId } }).catch(() => {});
}

/** 표현 지우기. 내용은 DB 트리거(expressions_purge)가 바로 지운다. 이 표현만 저장한 글과 사진도 같이 지워진다 */
export async function deleteExpression(id: string) {
  const { error } = await supabase.from('expressions').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
  libraryChanged({ deleted: id });
  sweepPhotos();
}

/** 저장한 문장의 출처. Claude에서 저장했으면 그 앱 이름 */
export function sourceLabel(x: { source: string; source_app: string | null }): string {
  return (x.source === 'llm_import' && x.source_app) || (t.library.sources[x.source] ?? x.source);
}

/** 검토할 글의 출처. 텍스트 공유만 빼고, 보낸 앱을 알면 그 이름 */
export function captureSourceLabel(x: { source: string; source_app: string | null }): string {
  return x.source !== 'share_text' && x.source_app ? x.source_app : sourceLabel(x);
}
