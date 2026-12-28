import type { Session } from '@supabase/supabase-js';

import { isNetworkError } from './connection';
import { supabase } from './supabase';

/**
 * 지금 익명 계정에 ID(이메일)·PW를 붙이고(/link-email, 확인 메일 없음) 그 ID·PW로 다시 로그인한다.
 *   PW를 붙이면 서버가 기존 세션(refresh token)을 끊기 때문이다. 같은 user id라 기록은 그대로다
 * code: 서버가 준 오류 코드(email_taken 등), 'network', 'relogin'(붙이기는 됐는데 다시 로그인 실패), 'internal'(그 밖)
 */
export async function linkEmail(email: string, password: string): Promise<{ session: Session; email: string } | { code: string }> {
  const { data, error } = await supabase.functions.invoke('link-email', { body: { email, password } });
  if (error) {
    if (isNetworkError(error)) return { code: 'network' };
    // 서버가 준 오류 코드 (FunctionsHttpError.context는 응답)
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    const code = typeof body?.error === 'string' ? body.error : 'internal';
    // 전에 눌렀을 때 서버에서는 붙었는데 답을 받지 못했거나 다시 로그인하지 못했다 → 같은 ID·PW로 로그인되면 이어서 한다
    if (code !== 'already_linked') return { code };
    const again = await supabase.auth.signInWithPassword({ email, password });
    if (again.data.session) return { session: again.data.session, email };
    return { code: isNetworkError(again.error) ? 'network' : code };
  }
  const signIn = await supabase.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session) return { code: 'relogin' };
  return { session: signIn.data.session, email: data?.email ?? email };
}
