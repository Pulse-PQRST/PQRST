// 검토 탭 목록을 홈 버튼·탭 배지·검토 탭이 같이 쓴다.
// Realtime 구독 없이: 앱이 앞으로 올 때·화면 포커스·당겨서 새로고침, 분석 중인 게 있으면 4초마다
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { type Capture, fetchInbox, inboxState, needsAttention } from './review';
import { errorMessage } from './errors';
import { useReconnected } from './use-connection';

interface InboxValue {
  captures: Capture[];
  loading: boolean;
  error: string | null;
  attentionCount: number;
  refresh: () => Promise<void>;
}

const Ctx = createContext<InboxValue>({
  captures: [],
  loading: true,
  error: null,
  attentionCount: 0,
  refresh: async () => {},
});

const POLL_MS = 4000;

export function InboxProvider({ children }: { children: ReactNode }) {
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(() => {
    if (inFlight.current) return Promise.resolve();
    inFlight.current = true;
    return fetchInbox()
      .then((list) => {
        setCaptures(list);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => {
        inFlight.current = false;
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  useReconnected(refresh);

  const analyzing = captures.some((c) => inboxState(c) === 'analyzing');
  useEffect(() => {
    if (!analyzing) return;
    const t = setInterval(refresh, POLL_MS);
    return () => clearInterval(t);
  }, [analyzing, refresh]);

  const attentionCount = useMemo(() => captures.filter((c) => needsAttention(inboxState(c))).length, [captures]);

  return <Ctx.Provider value={{ captures, loading, error, attentionCount, refresh }}>{children}</Ctx.Provider>;
}

export function useInbox() {
  return useContext(Ctx);
}
