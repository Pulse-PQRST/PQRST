// app_settings 읽기 — 환율·하루 상한(/costs 표시), 통계 제외·적응형 레벨(/settings에서 바꿈)
import 'server-only';

import { adminDb } from './supabase/admin';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;

/** evaluate_level이 읽는 수치 (migrations v2 기본값). 빈 키는 함수가 같은 기본값을 씀 */
export const ADAPTIVE_DEFAULTS = {
  min_graded: 20,
  window: 30,
  cooldown_days: 7,
  cooldown_graded: 20,
  up_accuracy: 0.85,
  up_hard_accuracy: 0.75,
  up_hard_min: 10,
  down_accuracy: 0.5,
  down_soft_accuracy: 0.7,
  down_easy_ratio: 0.3,
  easy_window: 20,
  min_level: 'A1',
  max_level: 'B2',
} as const;
export type AdaptiveLevel = { -readonly [K in keyof typeof ADAPTIVE_DEFAULTS]: (typeof ADAPTIVE_DEFAULTS)[K] extends string ? string : number };

export interface AppSettings {
  usdKrw: number | null;
  budgetUsd: number | null;
  /** 개발 계정(이메일 로그인) 통계 제외 — 기본 켬 */
  excludeDev: boolean;
  /** 관리자가 통계에서 뺀 사용자 id */
  excludedIds: string[];
  adaptive: AdaptiveLevel;
}

const KEYS = ['usd_krw', 'llm_daily_budget_usd', 'stats_exclude_dev', 'stats_excluded_user_ids', 'adaptive_level'];

export async function appSettings(): Promise<AppSettings> {
  const { data } = await adminDb().from('app_settings').select('key, value').in('key', KEYS);
  const raw = (k: string) => data?.find((r) => r.key === k)?.value as unknown;
  const numOrNull = (k: string) => {
    const v = raw(k);
    return typeof v === 'number' ? v : v == null ? null : Number(v) || null;
  };
  const ids = raw('stats_excluded_user_ids');
  const adaptive = raw('adaptive_level');
  return {
    usdKrw: numOrNull('usd_krw'),
    budgetUsd: numOrNull('llm_daily_budget_usd'),
    excludeDev: raw('stats_exclude_dev') !== false, // 마이그레이션 전(키 없음)에도 view는 안 거르지만 표시는 켬 기준
    excludedIds: Array.isArray(ids) ? ids.map(String) : [],
    adaptive: { ...ADAPTIVE_DEFAULTS, ...(adaptive && typeof adaptive === 'object' ? (adaptive as Partial<AdaptiveLevel>) : {}) },
  };
}
