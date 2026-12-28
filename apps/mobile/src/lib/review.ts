// 검토 탭 (F5) 데이터 — captures + candidates를 읽고 화면 상태를 계산한다
import { t } from '@/i18n';

import { isNetworkError } from './connection';
import { limitReset } from './dates';
import type { Grammar } from './grammar';
import { libraryChanged } from './library-changes';
import { sweepPhotos } from './purged-photos';
import { markRemoved, type SavedFrom } from './removed-candidates';
import { serverNow } from './server-clock';
import { supabase } from './supabase';
import type { ContextForm } from './text-match';

/** candidates.senses 한 칸 — 난이도·문법·읽기·팁은 뜻 단위 */
export interface CandidateSense {
  meaning: string;
  reading?: string | null;
  cefr?: string | null;
  grammar?: Grammar | null;
  tip?: string | null;
  in_context: boolean;
  matched_sense_id: string | null;
}

export interface Candidate {
  id: string;
  position: number;
  expression: string;
  base_form: string | null;
  norm_key: string;
  kind: string | null;
  pos: string | null;
  recommended: boolean;
  is_easy: boolean;
  senses: CandidateSense[];
  /** 제안하는 기본 태그의 key. []면 맞는 태그가 없고, null이면 저장 뒤 서버가 고른다 */
  tags: string[] | null;
  context_sentence: string | null;
  context_translation: string | null;
  context_truncated: boolean;
  /** removed: 저장했다가 저장 목록에서 지운 것. DB에는 saved로 남아 있고 앱이 가린다 (removed-candidates.ts) */
  state: 'pending' | 'saved' | 'discarded' | 'removed';
}

export interface Capture {
  id: string;
  lang: string;
  source: string;
  raw_text: string | null;
  image_path: string | null;
  source_app: string | null;
  status: 'analyzing' | 'done' | 'failed' | 'duplicate';
  error: string | null;
  created_at: string;
  /** 마지막 분석 시작 (처음 = 만든 때, 다시 시도·영역 다시 지정 때 새로) — v4 */
  analysis_started_at?: string | null;
  analyzed_at: string | null;
  reviewed_at: string | null;
  dismissed_at: string | null;
  candidates: Candidate[];
}

/** 목록 한 줄. 뜻·번역·태그는 글을 열 때 받는다 */
export type InboxCapture = Omit<Capture, 'candidates'> & {
  candidates: Pick<
    Candidate,
    'id' | 'position' | 'expression' | 'base_form' | 'norm_key' | 'recommended' | 'is_easy' | 'context_sentence' | 'state'
  >[];
};

/** 화면에 보이는 상태 (5-1) */
export type InboxState =
  | 'analyzing' // 분석 중
  | 'stuck' // 2분 넘게 분석 중 → 다시 시도
  | 'failed' // 실패 → 다시 시도
  | 'pending' // 검토할 표현 N개
  | 'duplicate' // 이미 저장된 표현이에요 (F7)
  | 'auto_saved' // 자동 저장됨 (추천하지 않아 안 고른 후보가 남아 있을 수 있다)
  | 'done'; // 검토 끝 (목록에서 숨김)

/** 저장한 적이 있는 후보. 그 뒤에 지웠어도 할 일은 아니다 */
export const wasSaved = (x: Pick<Candidate, 'state'>) => x.state === 'saved' || x.state === 'removed';

const STUCK_MS = 2 * 60 * 1000;

export function inboxState(c: InboxCapture, now = serverNow()): InboxState {
  if (c.reviewed_at || c.dismissed_at) return 'done';
  if (c.status === 'analyzing')
    return now - new Date(c.analysis_started_at ?? c.created_at).getTime() > STUCK_MS ? 'stuck' : 'analyzing';
  if (c.status === 'failed') return 'failed';
  if (c.status === 'duplicate') return 'duplicate';
  // 하나라도 자동 저장됐으면 할 일이 아니다. 나머지는 원할 때만 고른다
  if (c.candidates.some(wasSaved)) return 'auto_saved';
  if (c.candidates.some((x) => x.state === 'pending')) return 'pending';
  return 'done';
}

/** 배지·홈 버튼: 사용자가 봐야 하는 것 (분석 중과 자동 저장된 것은 제외) */
export function needsAttention(s: InboxState): boolean {
  return s === 'pending' || s === 'failed' || s === 'stuck' || s === 'duplicate';
}

const ROW_COLUMNS =
  'id, lang, source, raw_text, image_path, source_app, status, error, created_at, analysis_started_at, analyzed_at, reviewed_at, dismissed_at';
/** 이 글에서 저장한 뜻이 지워졌는지 */
const SAVED_FROM = 'contexts(senses(deleted_at, expressions(norm_key)))';
const INBOX_COLUMNS = `${ROW_COLUMNS}, ${SAVED_FROM}, candidates(id, position, expression, base_form, norm_key, recommended, is_easy, context_sentence, state)`;
const CAPTURE_COLUMNS =
  `${ROW_COLUMNS}, ${SAVED_FROM}, ` +
  'candidates(id, position, expression, base_form, norm_key, kind, pos, recommended, is_easy, senses, tags, context_sentence, context_translation, context_truncated, state)';

/**
 * 자동 저장된 글은 확인하지 않아도 되어 계속 쌓인다. 한 번에 부르면 할 일(고르기·실패)이 상한 밖으로 밀리므로 따로 부르고, 할 일을 위에 둔다.
 * 할 일은 홈 숫자와 배지로도 세므로 넉넉히 받는다. 50개에서 자르면 하나를 끝내도 숫자가 50에서 줄지 않는다
 * 이미 저장한 표현이 든 글(duplicate)은 저장된 후보가 있어도 할 일이다 (배지에도 센다)
 * saved는 저장된 후보가 있는 글인지 가르는 데만 쓴다
 */
export async function fetchInbox(): Promise<InboxCapture[]> {
  const open = (saved: string, limit: number) =>
    supabase
      .from('captures')
      .select(`${INBOX_COLUMNS}, ${saved}`)
      .eq('saved.state', 'saved')
      .is('reviewed_at', null)
      .is('dismissed_at', null)
      .order('created_at', { ascending: false })
      .limit(limit);
  const [todo, saved] = await Promise.all([
    open('saved:candidates(id)', 300).or('status.eq.duplicate,saved.is.null'),
    open('saved:candidates!inner(id)', 50).neq('status', 'duplicate'),
  ]);
  if (todo.error) throw todo.error;
  if (saved.error) throw saved.error;
  return [...todo.data, ...saved.data].map((x) => toCapture(x as unknown as Row<InboxCapture>));
}

export async function fetchCapture(id: string): Promise<Capture | null> {
  // 다른 기기에서 지운 글은 내용이 비어 있다
  const { data, error } = await supabase.from('captures').select(CAPTURE_COLUMNS).eq('id', id).is('purged_at', null).maybeSingle();
  if (error) throw error;
  return data ? toCapture(data as unknown as Row<Capture>) : null;
}

/** 서버가 지금 분석하고 있는지. 다시 분석하는 요청이 실패했을 때, 답만 못 받은 것인지 가린다 */
export async function analyzingNow(id: string): Promise<boolean> {
  const latest = await fetchCapture(id).catch(() => null);
  return !!latest && inboxState(latest) === 'analyzing';
}

type Row<C> = C & { contexts: SavedFrom[] | null };

function toCapture<C extends InboxCapture>({ contexts, ...c }: Row<C>): C {
  const candidates = markRemoved<InboxCapture['candidates'][number]>(c.candidates ?? [], contexts ?? []);
  return { ...c, candidates: [...candidates].sort((a, b) => a.position - b.position) } as unknown as C;
}

async function stamp(id: string, column: 'reviewed_at' | 'dismissed_at') {
  const { error } = await supabase.from('captures').update({ [column]: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
}

/** 검토 끝 표시 (F7 '확인', 자동 저장 확인) */
export const markReviewed = (id: string) => stamp(id, 'reviewed_at');

/** 목록에서 지우기. 글과 분석 결과는 DB 트리거(captures_purge)가 바로 지운다. 되돌릴 수 없다 */
export async function dismiss(id: string) {
  await stamp(id, 'dismissed_at');
  sweepPhotos();
}

/** 분석 중이던 것 가운데 끝난 것이 있는지. 기다리는 동안 목록 전체를 되풀이해 받지 않으려고 */
export async function anyFinished(ids: string[]): Promise<boolean> {
  const { data, error } = await supabase.from('captures').select('id').in('id', ids).eq('status', 'analyzing');
  if (error) throw error;
  return data.length < ids.length;
}

export async function retryAnalysis(id: string): Promise<string | null> {
  const { error } = await supabase.functions.invoke('analyze', { body: { capture_id: id } });
  if (!error) return null;
  return isNetworkError(error) ? t.errors.network : t.errors.retryFailed;
}

// /confirm (supabase/functions/_shared/confirm.ts Selection과 같은 모양)
/** 직접 입력(5-4)에서 /define이 채운 뜻 정보 */
export interface SenseDetails {
  reading?: string | null;
  cefr?: string | null;
  grammar?: Grammar | null;
  tip?: string | null;
  pos?: string | null;
  tags?: string[] | null;
}
export interface SelectionSense {
  meaning: string;
  index?: number | null;
  matched_sense_id?: string | null;
  details?: SenseDetails | null;
}
export interface Selection {
  candidate_id?: string | null;
  expression: string;
  base_form?: string | null;
  context_sentence?: string | null;
  senses: SelectionSense[];
  edited?: boolean;
  /** 붙일 태그 전부 (tagRef). null이면 서버가 정한다 */
  tags?: string[] | null;
}
export interface ConfirmItem {
  expression_id: string;
  expression: string;
  outcome: 'new' | 'new_sense' | 'resaved';
  senses: { sense_id: string; meaning: string; outcome: 'new' | 'resaved' }[];
}

/** 5-4 직접 입력 — 후보에 없는 표현의 뜻 하나를 /define이 채움. 실패하면 null → 뜻 직접 입력 */
export interface DefineResult {
  expression: string;
  base_form: string | null;
  meaning: string;
  details: SenseDetails;
}
export async function defineExpression(expression: string, sentence: string | null, lang: string): Promise<DefineResult | null> {
  const { data, error } = await supabase.functions.invoke('define', { body: { expression, sentence, lang } });
  if (error || !data?.meaning) return null;
  return data as DefineResult;
}

export async function confirm(captureId: string, items: Selection[]): Promise<ConfirmItem[]> {
  const { data, error } = await supabase.functions.invoke('confirm', { body: { capture_id: captureId, items } });
  if (error) throw error;
  libraryChanged({ added: true });
  return (data as { items: ConfirmItem[] }).items;
}

/** 지난 문맥 보기 (7-2) — contexts엔 expression_id가 없어서 뜻을 거쳐 거른다 (senses!inner) */
export async function fetchContexts(expressionId: string) {
  const { data, error } = await supabase
    .from('contexts')
    .select(
      'id, capture_id, sentence, translation, source, source_app, saved_at, ' +
        'quiz_items(model_answer, blank:prompt->>sentence), captures(candidates(expression, base_form)), senses!inner(meaning, expression_id)',
    )
    .eq('senses.expression_id', expressionId)
    .order('saved_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return data as unknown as (ContextForm & {
    id: string;
    capture_id: string | null;
    translation: string | null;
    source: string;
    source_app: string | null;
    saved_at: string;
    senses: { meaning: string } | null;
  })[];
}

/** 매칭된 기존 뜻 (7-2 안내용). 표현 id는 지난 문맥을 볼 때 쓴다. 그 사이 지웠으면 null */
export async function savedSense(senseId: string): Promise<{ expression_id: string; meaning: string } | null> {
  const { data, error } = await supabase.from('senses').select('expression_id, meaning').eq('id', senseId).is('deleted_at', null).maybeSingle();
  if (error) throw error;
  return data;
}

export async function imageUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('captures').createSignedUrl(path, 600).catch(() => ({ data: null }));
  return data?.signedUrl ?? null;
}

/** 다시 분석해도 결과가 같은 실패인지. 지원하지 않는 언어이거나 읽을 수 없는 사진 (사진은 영역을 다시 지정하면 될 수 있다) */
export const retryUseless = (capture: Pick<Capture, 'error' | 'analyzed_at'>, now: number): boolean =>
  capture.error === 'unsupported_language' || capture.error === 'unsupported_image_type' || limitedToday(capture, now);

/** 한 사람의 하루 AI 한도를 다 써서 내일까지 분석할 수 없는지. 언제 실패했는지 모르면 막지 않는다 */
export const limitedToday = ({ error, analyzed_at }: Pick<Capture, 'error' | 'analyzed_at'>, now: number): boolean =>
  error === 'llm_user_budget_exceeded' && !!analyzed_at && !limitReset(analyzed_at, now);

/** 실패 이유 한 줄 — 사용자에게 키·코드 이름은 보여주지 않는다. now는 화면에서 useNow()로 */
export function errorText({ error: code, analyzed_at }: Pick<Capture, 'error' | 'analyzed_at'>, now: number): string {
  if (!code) return t.errors.analysis.other;
  if (code === 'no_expressions') return t.errors.analysis.noExpressions;
  if (code === 'unsupported_language') return t.errors.analysis.unsupportedLanguage;
  if (code === 'unsupported_image_type') return t.errors.analysis.imageUnreadable;
  // 키가 없거나 거절됨(401·403) → 사용자가 할 수 있는 게 없음
  if (code === 'llm_missing_api_key' || code === 'llm_http_401' || code === 'llm_http_403')
    return t.errors.analysis.serverConfig;
  if (code === 'llm_consent_required') return t.errors.analysis.consentRequired;
  // 한 사람의 하루 AI 한도 → 내일 다시 됨. 날이 지난 뒤에도 '내일'이라고 하면 하루를 더 기다린다
  if (code === 'llm_user_budget_exceeded')
    return limitReset(analyzed_at, now) ? t.errors.analysis.limitReset : t.errors.analysis.dailyLimit;
  // 시간 초과·네트워크·과부하·하루 예산 상한 → 다시 시도하면 될 수 있음
  if (
    code === 'llm_network' ||
    code === 'llm_budget_exceeded' ||
    code === 'llm_budget_unavailable' ||
    code === 'llm_http_408' ||
    code === 'llm_http_429' ||
    /^llm_http_5\d\d$/.test(code) ||
    code.includes('timeout')
  )
    return t.errors.analysis.tryLater;
  return t.errors.analysis.other;
}
