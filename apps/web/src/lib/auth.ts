// 관리자만 (plan.md §13.1): Supabase 이메일 로그인 + app_metadata.role = 'admin' (대시보드·SQL로 지정)
//   앱의 익명 로그인과 별개. 아니면 /login 또는 403
import { redirect } from 'next/navigation';
import 'server-only';

import { authClient } from './supabase/server';

export type AdminCheck = { ok: true; email: string } | { ok: false; reason: 'not_admin'; email: string | null };

export async function checkAdmin(): Promise<AdminCheck | null> {
  const supabase = await authClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return null;
  if (user.app_metadata?.role === 'admin') return { ok: true, email: user.email ?? '' };
  return { ok: false, reason: 'not_admin', email: user.email ?? null };
}

/** 관리자 페이지 맨 위에서 — 로그인 안 했으면 /login, 관리자가 아니면 403 화면은 레이아웃이 보여줌 */
export async function requireAdmin(): Promise<AdminCheck> {
  const r = await checkAdmin();
  if (!r) redirect('/login');
  return r;
}
