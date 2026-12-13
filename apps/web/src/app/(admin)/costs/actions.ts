'use server';
// 환율·하루 상한 저장 (app_settings) — 관리자만
import { revalidatePath } from 'next/cache';

import { requireAdmin } from '@/lib/auth';
import { adminDb } from '@/lib/supabase/admin';

export async function saveSettings(_: string | null, form: FormData): Promise<string | null> {
  const who = await requireAdmin();
  if (!who.ok) return '관리자만 바꿀 수 있어요';
  const rate = String(form.get('usd_krw') ?? '').trim();
  const budget = String(form.get('llm_daily_budget_usd') ?? '').trim();
  const rows: { key: string; value: number | null }[] = [];
  if (rate !== '') {
    const v = Number(rate);
    if (!Number.isFinite(v) || v <= 0) return '환율은 0보다 큰 숫자로';
    rows.push({ key: 'usd_krw', value: v });
  }
  if (budget !== '') {
    const v = Number(budget);
    if (!Number.isFinite(v) || v < 0) return '하루 상한은 0 이상 숫자로 (0이면 LLM을 부르지 않음)';
    rows.push({ key: 'llm_daily_budget_usd', value: v });
  }
  if (!rows.length) return null;
  const { error } = await adminDb().from('app_settings').upsert(rows, { onConflict: 'key' });
  if (error) return error.message;
  revalidatePath('/costs');
  revalidatePath('/');
  return '저장했어요';
}
