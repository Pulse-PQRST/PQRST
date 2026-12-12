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
  | 'onboarding_completed';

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
