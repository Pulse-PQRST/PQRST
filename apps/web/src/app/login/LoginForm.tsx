'use client';
import { useActionState } from 'react';

import { signIn } from './actions';

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="login">
      <h1>jupjup 관리자</h1>
      <input name="email" type="email" placeholder="이메일" autoComplete="username" required />
      <input name="password" type="password" placeholder="비밀번호" autoComplete="current-password" required />
      <button type="submit" disabled={pending}>
        {pending ? '로그인 중…' : '로그인'}
      </button>
      {error && <p className="error">{error}</p>}
      <p className="muted">관리자 계정(app_metadata.role = admin)만 들어올 수 있어요</p>
    </form>
  );
}
