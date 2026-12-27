// 에러를 사람이 읽을 문장으로
//   서버(Postgres, Edge Function)가 준 메시지는 영어라 화면에 보이지 않고 콘솔에만 남긴다. 화면에는 앱이 쓴 문구(UserError)만 보인다
import { t } from '@/i18n';

import { isNetworkError } from './connection';
import { userText } from './user-error';

export function errorMessage(e: unknown, fallback: string = t.errors.generic): string {
  if (isNetworkError(e)) return t.errors.network;
  const text = userText(e);
  if (text) return text;
  console.warn('error', (e as { message?: unknown } | null)?.message ?? String(e));
  return fallback;
}
