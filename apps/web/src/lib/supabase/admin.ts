// secret 키 클라이언트 — 서버에서만 (plan.md §13.1: secret 키는 브라우저 번들 금지, NEXT_PUBLIC_ 금지)
//   admin 스키마 view·원문·설정 저장. RLS를 우회하므로 requireAdmin() 뒤에서만 부른다
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import 'server-only';

import { env } from './server';

let client: SupabaseClient | null = null;

export function adminDb(): SupabaseClient {
  client ??= createClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('SUPABASE_SECRET_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

/** admin 스키마 view 읽기 (클라우드는 대시보드 API 설정 Exposed schemas에 admin 추가 필요) */
export function views() {
  return adminDb().schema('admin');
}
