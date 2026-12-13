'use server';
import { redirect } from 'next/navigation';

import { authClient } from '@/lib/supabase/server';

export async function signIn(_: string | null, form: FormData): Promise<string | null> {
  const supabase = await authClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get('email') ?? ''),
    password: String(form.get('password') ?? ''),
  });
  if (error) return '이메일 또는 비밀번호가 맞지 않아요';
  redirect('/');
}

export async function signOut() {
  const supabase = await authClient();
  await supabase.auth.signOut();
  redirect('/login');
}
