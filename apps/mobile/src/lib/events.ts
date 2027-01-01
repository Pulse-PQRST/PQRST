// 가설 지표 이벤트 — events 테이블에 직접 insert (RLS: 내 행만, 수정·삭제 불가)
import { Platform } from 'react-native';

import { supabase } from './supabase';

export type EventName =
  | 'app_opened'
  | 'share_opened'
  | 'share_over_limit'
  | 'share_cancelled'
  | 'share_failed'
  | 'llm_import'
  | 'notification_scheduled'
  | 'onboarding_completed' // 온보딩 끝에 한 번. 계정이 끝에 생겨서 단계별 이벤트는 없다
  // 운영 지표 (관리자 웹)
  | 'sense_edited' // {sense_id?, candidate_id?, where: 'review'|'detail', fields?}
  | 'practice_completed' // {lang, tagged, retry, cards, known} — 카드 연습 한 세트. 복습 기록은 남지 않는다
  | 'sense_deleted' // {sense_id} — 9-4 편집에서 뜻 삭제
  | 'setting_changed' // {key, from, to}
  | 'level_changed' // {lang, from, to, reason: 'manual'} — 자동은 DB evaluate_level이 기록
  | 'share_selection'; // 1-3 {sentences_total, sentences_selected, chars, edited} — 공유 시트가 큐로 보냄

/** setting_changed — 값이 같으면 남기지 않음 */
export function logSettingChanged(key: string, from: unknown, to: unknown) {
  if (JSON.stringify(from) === JSON.stringify(to)) return;
  logEvent('setting_changed', { key, from, to });
}

/** 어느 앱에서 남긴 이벤트인지 — props.platform: ios | web | android */
export const PLATFORM = Platform.OS;

export async function logEvent(name: EventName, props: Record<string, unknown> = {}, clientTs = new Date()) {
  const { error } = await supabase
    .from('events')
    .insert({ name, props: { platform: PLATFORM, ...props }, client_ts: clientTs.toISOString() });
  if (error) console.warn('event', name, error.message);
  return !error;
}

export async function logEvents(rows: { name: string; props: Record<string, unknown>; client_ts: string }[]) {
  if (!rows.length) return true;
  // 공유 확장이 쌓은 이벤트(iOS만)도 같은 키로
  const { error } = await supabase
    .from('events')
    .insert(rows.map((r) => ({ ...r, props: { platform: PLATFORM, ...r.props } })));
  if (error) console.warn('events', error.message);
  return !error;
}
