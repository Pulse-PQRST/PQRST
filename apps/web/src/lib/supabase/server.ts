// 로그인 확인용 클라이언트 (publishable 키 + 쿠키 세션) — 서버 컴포넌트·서버 액션에서
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import 'server-only';

export function env(name: 'NEXT_PUBLIC_SUPABASE_URL' | 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY' | 'SUPABASE_SECRET_KEY'): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name}이 없어요 (apps/web/.env.local 또는 Vercel 환경 변수)`);
  return v;
}

export async function authClient() {
  const store = await cookies();
  return createServerClient(env('NEXT_PUBLIC_SUPABASE_URL'), env('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // 서버 컴포넌트에서는 쿠키를 못 씀 — proxy.ts가 세션을 갱신한다
        }
      },
    },
  });
}
