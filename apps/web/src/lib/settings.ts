// app_settings (환율·하루 상한) 읽기 — 관리자 웹 /costs에서 바꿈
import 'server-only';

import { adminDb } from './supabase/admin';

export async function appSettings(): Promise<{ usdKrw: number | null; budgetUsd: number | null }> {
  const { data } = await adminDb().from('app_settings').select('key, value').in('key', ['usd_krw', 'llm_daily_budget_usd']);
  const get = (k: string) => {
    const v = data?.find((r) => r.key === k)?.value;
    return typeof v === 'number' ? v : v == null ? null : Number(v) || null;
  };
  return { usdKrw: get('usd_krw'), budgetUsd: get('llm_daily_budget_usd') };
}
