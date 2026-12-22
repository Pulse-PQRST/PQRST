import type { Session } from '@supabase/supabase-js';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { t } from '@/i18n';

import { supabase } from './supabase';

type SessionState =
  | { status: 'loading' }
  /** 저장된 세션 없음 — 아직 계정을 만들지 않음. 온보딩 끝 '시작하기'에서 start()로 익명 계정을 만든다 */
  | { status: 'none' }
  | { status: 'ready'; session: Session }
  | { status: 'error'; message: string };

export interface SignUpError {
  code: string;
  detail?: string;
}

const SessionContext = createContext<{
  state: SessionState;
  retry: () => void;
  /**
   * 익명 계정 만들기 (status 'none'에서). afterCreate(온보딩 결과 저장)까지 끝난 뒤 state가 'ready'로 바뀐다.
   * 실패하면 오류 문구, 성공하면 null
   */
  start: (afterCreate?: (userId: string) => Promise<string | null>) => Promise<string | null>;
  /**
   * 회원가입 (status 'none'에서, 온보딩 마지막 단계). 익명 계정을 만들고 /link-email로 ID(이메일)·PW를 바로 붙인 뒤
   * 그 ID·PW로 다시 로그인한다 — 확인 메일 없음. afterCreate(온보딩 결과 저장)까지 끝나면 'ready'가 된다.
   * 실패하면 code: link-email 오류 코드(email_taken 등), 'relogin'(붙이기는 됐는데 다시 로그인 실패),
   * 'save_failed'(가입은 됐는데 afterCreate 실패, detail에 이유). 다시 누르면 남은 것만 한다. 성공하면 null
   */
  signUp: (
    email: string,
    password: string,
    afterCreate?: (userId: string) => Promise<string | null>,
  ) => Promise<SignUpError | null>;
}>({
  state: { status: 'loading' },
  retry: () => {},
  start: async () => null,
  signUp: async () => null,
});

// 개발용 고정 계정: apps/mobile/.env.local에 EXPO_PUBLIC_DEV_EMAIL·EXPO_PUBLIC_DEV_PASSWORD가 있으면
//   익명 대신 그 계정으로 로그인 → 재설치·기기를 바꿔도 같은 사용자. 계정은 Supabase 대시보드에서 사람마다 하나.
//   .env.local은 git·EAS 업로드에서 빠지므로 배포본은 익명만.
const DEV_EMAIL = process.env.EXPO_PUBLIC_DEV_EMAIL?.trim().toLowerCase() || null;
const DEV_PASSWORD = process.env.EXPO_PUBLIC_DEV_PASSWORD || null;
export const DEV_ACCOUNT = DEV_EMAIL && DEV_PASSWORD ? DEV_EMAIL : null;

/**
 * 저장된 세션이 있으면 그대로, 개발 계정이 설정돼 있으면 그 계정으로 로그인.
 * 그 밖에는 계정을 바로 만들지 않고 'none' — 온보딩을 마칠 때 start()로 익명 계정을 만든다
 * (열자마자 만들면 봇·바로 나간 방문자마다 빈 계정이 생김)
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const creating = useRef(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase.auth.getSession();
      if (cancelled) return;
      const current = data.session;
      // 개발 계정이 설정돼 있는데 다른 사용자(예: 익명 세션)로 들어와 있으면 개발 계정으로 바꿈
      if (current && (!DEV_ACCOUNT || current.user.email?.toLowerCase() === DEV_ACCOUNT)) {
        return setState({ status: 'ready', session: current });
      }
      if (error) console.warn('getSession', error.message);
      if (!DEV_ACCOUNT) return setState({ status: 'none' });

      const signIn = await supabase.auth.signInWithPassword({ email: DEV_ACCOUNT, password: DEV_PASSWORD! });
      if (cancelled) return;
      if (signIn.error || !signIn.data.session) {
        const why = signIn.error?.message ?? t.errors.sessionFailed;
        setState({ status: 'error', message: `개발 계정(${DEV_ACCOUNT}) 로그인 실패: ${why}` }); // i18n-ignore 개발 계정 전용
      } else {
        setState({ status: 'ready', session: signIn.data.session });
      }
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // 온보딩 결과를 저장하는 동안(start)은 세션을 넘기지 않음 — 다 저장한 뒤 start가 넘김
      if (session && creating.current) return;
      // 계정은 만들었는데 온보딩 저장이 실패한 채('none') 토큰 갱신 등이 오면 그대로 둠 — 고르던 온보딩 화면이 사라지지 않게.
      //   로그인(첫 화면의 로그인·다시 시작하기)만 넘김
      if (session) setState((s) => (s.status === 'none' && event !== 'SIGNED_IN' ? s : { status: 'ready', session }));
      // 갱신 실패 등으로 세션이 사라지면 처음 상태로 (개발 계정은 다시 로그인)
      else if (event === 'SIGNED_OUT') {
        if (DEV_ACCOUNT) setAttempt((n) => n + 1);
        else setState({ status: 'none' });
      }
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

  const start = useCallback(async (afterCreate?: (userId: string) => Promise<string | null>) => {
    creating.current = true;
    try {
      // 다시 누른 경우(저장 실패 뒤): 이미 만든 계정을 그대로 씀
      const existing = (await supabase.auth.getSession()).data.session;
      let session = existing;
      if (!session) {
        const { data, error } = await supabase.auth.signInAnonymously();
        if (error || !data.session) return error?.message ?? t.errors.sessionFailed;
        session = data.session;
      }
      const err = afterCreate ? await afterCreate(session.user.id) : null;
      if (err) return err;
      setState({ status: 'ready', session });
      return null;
    } finally {
      creating.current = false;
    }
  }, []);

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      afterCreate?: (userId: string) => Promise<string | null>,
    ): Promise<SignUpError | null> => {
      // 끝날 때까지 세션을 넘기지 않음 — 익명 계정이 생기는 순간 화면이 바뀌어 가입 화면이 사라지지 않게
      creating.current = true;
      try {
        // 저장 실패 뒤나 가입 실패 뒤(중복 ID 등) 다시 누르면 이미 만든 계정을 그대로 씀 — 빈 계정이 쌓이지 않게
        let session = (await supabase.auth.getSession()).data.session;
        if (!session) {
          const { data, error } = await supabase.auth.signInAnonymously();
          if (error || !data.session) return { code: 'internal' };
          session = data.session;
        }
        // 가입은 끝났고 온보딩 저장만 실패했던 경우에는 다시 붙이지 않음
        if (session.user.email?.toLowerCase() !== email) {
          const { error: err } = await supabase.functions.invoke('link-email', { body: { email, password } });
          if (err) {
            // 서버가 준 오류 코드 (FunctionsHttpError.context는 응답)
            const body = await (err as { context?: Response }).context?.json?.().catch(() => null);
            return { code: typeof body?.error === 'string' ? body.error : 'internal' };
          }
          // PW를 붙이면 서버가 익명 세션(refresh token)을 끊는다 → 방금 정한 ID·PW로 다시 로그인. 같은 user id
          const signIn = await supabase.auth.signInWithPassword({ email, password });
          if (signIn.error || !signIn.data.session) return { code: 'relogin' };
          session = signIn.data.session;
        }
        const err = afterCreate ? await afterCreate(session.user.id) : null;
        if (err) return { code: 'save_failed', detail: err };
        setState({ status: 'ready', session });
        return null;
      } finally {
        creating.current = false;
      }
    },
    [],
  );

  return <SessionContext.Provider value={{ state, retry, start, signUp }}>{children}</SessionContext.Provider>;
}

export function useSessionState() {
  return useContext(SessionContext);
}

/** ready 상태 아래(탭 화면)에서만 쓴다 */
export function useSession(): Session {
  const { state } = useContext(SessionContext);
  if (state.status !== 'ready') throw new Error('useSession은 세션 준비 후에만 쓸 수 있어요.'); // i18n-ignore 개발자용
  return state.session;
}
