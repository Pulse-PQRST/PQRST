// 에러를 사람이 읽을 문장으로
//   supabase-js의 PostgrestError·FunctionsError는 Error 인스턴스가 아닌 경우가 있어서
//   `e instanceof Error ? e.message : String(e)`가 '[object Object]'를 만든다 → .message를 직접 꺼낸다
import { t } from '@/i18n';

import { isNetworkError } from './connection';

export function errorMessage(e: unknown, fallback: string = t.errors.generic): string {
  if (isNetworkError(e)) return t.errors.network;
  if (typeof e === 'string') return e || fallback;
  if (e && typeof e === 'object') {
    const m = (e as { message?: unknown }).message;
    if (typeof m === 'string' && m.trim()) return m;
  }
  return fallback;
}
