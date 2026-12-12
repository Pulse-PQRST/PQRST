import type { Session } from '@supabase/supabase-js';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';

import { supabase } from './supabase';

type SessionState =
  | { status: 'loading' }
  | { status: 'ready'; session: Session }
  | { status: 'error'; message: string };

const SessionContext = createContext<{ state: SessionState; retry: () => void }>({
  state: { status: 'loading' },
  retry: () => {},
});

/** 저장된 세션이 없으면 익명 로그인 (MVP는 익명만, docs/questions.md) */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session) return setState({ status: 'ready', session: data.session });
      if (error) console.warn('getSession', error.message);

      const signIn = await supabase.auth.signInAnonymously();
      if (cancelled) return;
      if (signIn.error || !signIn.data.session) {
        setState({ status: 'error', message: signIn.error?.message ?? '세션을 만들지 못했어요.' });
      } else {
        setState({ status: 'ready', session: signIn.data.session });
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) setState({ status: 'ready', session });
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  return <SessionContext.Provider value={{ state, retry }}>{children}</SessionContext.Provider>;
}

export function useSessionState() {
  return useContext(SessionContext);
}

/** ready 상태 아래(탭 화면)에서만 쓴다 */
export function useSession(): Session {
  const { state } = useContext(SessionContext);
  if (state.status !== 'ready') throw new Error('useSession은 세션 준비 후에만 쓸 수 있어요.');
  return state.session;
}
