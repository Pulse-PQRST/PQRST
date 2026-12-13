// 가설 지표 이벤트 (plan.md §9) — events 테이블에 직접 insert (RLS: 내 행만, 수정·삭제 불가)
import { supabase } from './supabase';

export type EventName =
  | 'app_opened'
  | 'share_opened'
  | 'share_over_limit'
  | 'share_cancelled'
  | 'share_failed'
  | 'llm_import'
  | 'notification_scheduled'
  | 'onboarding_completed'
  // §13.3 새 이벤트 (운영 지표 — 관리자 웹)
  | 'onboarding_step' // {step: '0-1'…'0-5', action: 'next'|'back'|'skip', lang?}
  | 'sense_edited' // {sense_id?, candidate_id?, where: 'review'|'detail'}
  | 'setting_changed' // {key, from, to}
  | 'level_changed' // {lang, from, to, reason: 'manual'} — 자동은 DB evaluate_level이 기록
  | 'share_selection'; // 1-3 {sentences_total, sentences_selected, chars, edited} — 공유 시트가 큐로 보냄

/** setting_changed — 값이 같으면 남기지 않음 */
export function logSettingChanged(key: string, from: unknown, to: unknown) {
  if (JSON.stringify(from) === JSON.stringify(to)) return;
  logEvent('setting_changed', { key, from, to });
}

export async function logEvent(name: EventName, props: Record<string, unknown> = {}, clientTs = new Date()) {
  const { error } = await supabase.from('events').insert({ name, props, client_ts: clientTs.toISOString() });
  if (error) console.warn('event', name, error.message);
  return !error;
}

export async function logEvents(rows: { name: string; props: Record<string, unknown>; client_ts: string }[]) {
  if (!rows.length) return true;
  const { error } = await supabase.from('events').insert(rows);
  if (error) console.warn('events', error.message);
  return !error;
}
