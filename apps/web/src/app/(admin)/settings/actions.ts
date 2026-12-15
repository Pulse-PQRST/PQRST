'use server';
// 관리자 설정 저장 (app_settings) — 관리자만. 환율·하루 상한 · 통계 제외 · 적응형 레벨 수치
import { revalidatePath } from 'next/cache';

import { requireAdmin } from '@/lib/auth';
import { ADAPTIVE_DEFAULTS, appSettings, LEVELS } from '@/lib/settings';
import { adminDb } from '@/lib/supabase/admin';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function upsert(rows: { key: string; value: unknown }[]): Promise<string | null> {
  const { error } = await adminDb().from('app_settings').upsert(rows, { onConflict: 'key' });
  if (error) return error.message;
  revalidatePath('/', 'layout'); // 통계 제외는 모든 화면 숫자에 영향
  return null;
}

export async function saveCostSettings(_: string | null, form: FormData): Promise<string | null> {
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
  return (await upsert(rows)) ?? '저장했어요';
}

export async function saveExcludeDev(_: string | null, form: FormData): Promise<string | null> {
  const who = await requireAdmin();
  if (!who.ok) return '관리자만 바꿀 수 있어요';
  return (await upsert([{ key: 'stats_exclude_dev', value: form.get('exclude_dev') === 'on' }])) ?? '저장했어요';
}

/** 사용자 한 명을 통계에서 빼거나 다시 넣음 (사용자 상세·설정에서) */
export async function setUserExcluded(userId: string, excluded: boolean): Promise<void> {
  const who = await requireAdmin();
  if (!who.ok || !UUID_RE.test(userId)) return;
  const { excludedIds } = await appSettings();
  const next = excluded ? [...new Set([...excludedIds, userId])] : excludedIds.filter((x) => x !== userId);
  await upsert([{ key: 'stats_excluded_user_ids', value: next }]);
}

type Field = { min: number; max: number; int: boolean };
const NUM_FIELDS: Record<string, Field> = {
  min_graded: { min: 1, max: 1000, int: true },
  window: { min: 5, max: 500, int: true },
  cooldown_days: { min: 0, max: 90, int: true },
  cooldown_graded: { min: 0, max: 1000, int: true },
  up_accuracy: { min: 0, max: 1, int: false },
  up_hard_accuracy: { min: 0, max: 1, int: false },
  up_hard_min: { min: 0, max: 500, int: true },
  down_accuracy: { min: 0, max: 1, int: false },
  down_soft_accuracy: { min: 0, max: 1, int: false },
  down_easy_ratio: { min: 0, max: 1, int: false },
  easy_window: { min: 1, max: 500, int: true },
};

export async function saveAdaptiveLevel(_: string | null, form: FormData): Promise<string | null> {
  const who = await requireAdmin();
  if (!who.ok) return '관리자만 바꿀 수 있어요';
  const out: Record<string, number | string> = {};
  for (const [k, f] of Object.entries(NUM_FIELDS)) {
    const raw = String(form.get(k) ?? '').trim();
    const v = raw === '' ? Number(ADAPTIVE_DEFAULTS[k as keyof typeof ADAPTIVE_DEFAULTS]) : Number(raw);
    if (!Number.isFinite(v) || v < f.min || v > f.max || (f.int && !Number.isInteger(v))) {
      return `${k}: ${f.min}~${f.max} ${f.int ? '정수' : '숫자'}로`;
    }
    out[k] = v;
  }
  const minL = String(form.get('min_level') ?? 'A1');
  const maxL = String(form.get('max_level') ?? 'B2');
  const iMin = LEVELS.indexOf(minL as (typeof LEVELS)[number]);
  const iMax = LEVELS.indexOf(maxL as (typeof LEVELS)[number]);
  if (iMin < 0 || iMax < 0 || iMin > iMax) return '최저 레벨은 최고 레벨보다 낮거나 같게';
  if (Number(out.down_accuracy) > Number(out.down_soft_accuracy)) return 'down_accuracy는 down_soft_accuracy보다 작거나 같게';
  if (Number(out.down_soft_accuracy) >= Number(out.up_accuracy)) return '내림 기준(down_soft)은 올림 기준(up)보다 낮게';
  out.min_level = minL;
  out.max_level = maxL;
  return (await upsert([{ key: 'adaptive_level', value: out }])) ?? '저장했어요 — 다음 퀴즈 세션 완료부터 적용';
}
