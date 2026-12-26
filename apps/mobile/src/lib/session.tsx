import type { Session } from '@supabase/supabase-js';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { t } from '@/i18n';

import { isNetworkError } from './connection';
import { errorMessage } from './errors';
import { canReuseAccount, sessionStatus } from './session-state';
import { forgetRefreshFailure, supabase } from './supabase';

type SessionState =
  | { status: 'loading' }
  /** 저장된 세션 없음 — 아직 계정을 만들지 않음. 온보딩 끝 '시작하기'에서 start()로 익명 계정을 만든다 */
  | { status: 'none' }
  /** 저장된 세션은 있는데 연결이 안 돼 토큰을 갱신하지 못함. 연결되면 저절로 'ready'가 된다 */
  | { status: 'offline' }
  | { status: 'ready'; session: Session };

export interface SignUpError {
  code: string;
  detail?: string;
}

/** 처음 확인이 이보다 오래 걸리면 연결 안 됨 화면을 먼저 보인다 (auth-js는 30초 가까이 다시 해 본다) */
const SLOW_MS = 6000;
const RETRY_MS = 5000;

const SessionContext = createContext<{
  state: SessionState;
  /** 'offline'에서 바로 다시 확인 */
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

/**
 * 저장된 세션이 있으면 그대로 들어간다.
 * 없으면 계정을 바로 만들지 않고 'none' — 온보딩을 마칠 때 start()로 익명 계정을 만든다
 * (열자마자 만들면 봇·바로 나간 방문자마다 빈 계정이 생김)
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const creating = useRef(false);
  /** 이번 가입에서 이메일을 붙인 계정 */
  const createdId = useRef<string | null>(null);
  const checking = useRef(false);

  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) console.warn('getSession', error.message);
      const status = sessionStatus(data.session, error);
      // 확인하는 사이 로그인·가입으로 이미 들어왔으면 그대로 둔다
      setState((s) => {
        if (s.status !== 'loading' && s.status !== 'offline') return s;
        if (data.session) return { status: 'ready', session: data.session };
        return { status: status === 'offline' ? 'offline' : 'none' };
      });
    } catch (e) {
      console.warn('getSession', String(e));
      setState((s) => (s.status === 'loading' ? { status: 'offline' } : s));
    } finally {
      checking.current = false;
    }
  }, []);

  const retry = useCallback(() => {
    if (checking.current) return;
    forgetRefreshFailure();
    check();
  }, [check]);

  const offline = state.status === 'offline';
  useEffect(() => {
    if (!offline) return;
    const timer = setInterval(retry, RETRY_MS);
    return () => clearInterval(timer);
  }, [offline, retry]);

  useEffect(() => {
    (async () => {
      await check();
    })();
    const slow = setTimeout(() => setState((s) => (s.status === 'loading' ? { status: 'offline' } : s)), SLOW_MS);

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // 온보딩 결과를 저장하는 동안(start)은 세션을 넘기지 않음 — 다 저장한 뒤 start가 넘김
      if (session && creating.current) return;
      // 계정은 만들었는데 온보딩 저장이 실패한 채('none') 토큰 갱신 등이 오면 그대로 둠 — 고르던 온보딩 화면이 사라지지 않게.
      //   로그인(첫 화면의 로그인·다시 시작하기)만 넘김
      if (session) setState((s) => (s.status === 'none' && event !== 'SIGNED_IN' ? s : { status: 'ready', session }));
      // 갱신 실패 등으로 세션이 사라지면 처음 상태로
      else if (event === 'SIGNED_OUT') setState({ status: 'none' });
    });
    return () => {
      clearTimeout(slow);
      sub.subscription.unsubscribe();
    };
  }, [check]);

  const start = useCallback(async (afterCreate?: (userId: string) => Promise<string | null>) => {
    creating.current = true;
    try {
      // 다시 누른 경우(저장 실패 뒤): 이미 만든 계정을 그대로 씀
      let session = (await supabase.auth.getSession()).data.session;
      if (session && !canReuseAccount(session.user, createdId.current)) {
        setState({ status: 'ready', session });
        return null;
      }
      if (!session) {
        const { data, error } = await supabase.auth.signInAnonymously();
        if (error || !data.session) return errorMessage(error, t.errors.sessionFailed);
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
        if (session && !canReuseAccount(session.user, createdId.current)) {
          setState({ status: 'ready', session });
          return null;
        }
        if (!session) {
          const { data, error } = await supabase.auth.signInAnonymously();
          if (error || !data.session) return { code: isNetworkError(error) ? 'network' : 'internal' };
          session = data.session;
        }
        // 가입은 끝났고 온보딩 저장만 실패했던 경우에는 다시 붙이지 않음
        if (session.user.email?.toLowerCase() !== email) {
          const { error: err } = await supabase.functions.invoke('link-email', { body: { email, password } });
          if (err) {
            if (isNetworkError(err)) return { code: 'network' };
            // 서버가 준 오류 코드 (FunctionsHttpError.context는 응답)
            const body = await (err as { context?: Response }).context?.json?.().catch(() => null);
            return { code: typeof body?.error === 'string' ? body.error : 'internal' };
          }
          // PW를 붙이면 서버가 익명 세션(refresh token)을 끊는다 → 방금 정한 ID·PW로 다시 로그인. 같은 user id
          const signIn = await supabase.auth.signInWithPassword({ email, password });
          if (signIn.error || !signIn.data.session) return { code: 'relogin' };
          session = signIn.data.session;
          createdId.current = session.user.id;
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
