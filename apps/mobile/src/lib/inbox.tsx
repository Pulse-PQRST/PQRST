// 검토 탭 목록을 홈 버튼·탭 배지·검토 탭이 같이 쓴다.
// Realtime 구독 없이: 앱이 앞으로 올 때·화면 포커스·당겨서 새로고침, 분석 중인 게 있으면 4초마다 끝났는지만 묻고 끝나면 새로 받는다
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { sweepPhotos } from './purged-photos';
import { anyFinished, fetchInbox, type InboxCapture, inboxState, needsAttention } from './review';
import { errorMessage } from './errors';
import { useReconnected } from './use-connection';

interface InboxValue {
  captures: InboxCapture[];
  loading: boolean;
  error: string | null;
  attentionCount: number;
  refresh: () => Promise<void>;
  /** 저장하거나 지운 글을 바로 뺀다. 새로 받을 때까지 남아 있으면 다시 열어 또 저장할 수 있다 */
  drop: (id: string) => void;
}

const Ctx = createContext<InboxValue>({
  captures: [],
  loading: true,
  error: null,
  attentionCount: 0,
  refresh: async () => {},
  drop: () => {},
});

const POLL_MS = 4000;

export function InboxProvider({ children }: { children: ReactNode }) {
  const [captures, setCaptures] = useState<InboxCapture[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const dropped = useRef(new Set<string>());

  const refresh = useCallback(() => {
    // 받는 중에 또 부르면 끝난 뒤 한 번 더 받는다. 지금 받는 목록은 방금 지우거나 저장한 것보다 앞선 것일 수 있다
    if (running.current) {
      again.current = true;
      return running.current;
    }
    const run = async () => {
      do {
        again.current = false;
        await fetchInbox()
          .then((list) => {
            setCaptures(list.filter((c) => !dropped.current.has(c.id))); // 빼기 전에 부른 목록일 수 있다
            setError(null);
          })
          .catch((e) => setError(errorMessage(e)));
      } while (again.current);
      running.current = null;
      setLoading(false);
    };
    running.current = run();
    return running.current;
  }, []);

  const drop = useCallback((id: string) => {
    dropped.current.add(id);
    setCaptures((list) => list.filter((c) => c.id !== id));
  }, []);

  useEffect(() => {
    sweepPhotos(); // 지난번에 지우지 못한 사진
  }, []);

  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  useReconnected(refresh);

  const analyzing = captures.filter((c) => inboxState(c) === 'analyzing');
  const waiting = analyzing.map((c) => c.id).join();
  const latest = useRef(analyzing);
  useEffect(() => {
    latest.current = analyzing;
  });
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(async () => {
      const stuck = latest.current.some((c) => inboxState(c) !== 'analyzing');
      if (stuck || (await anyFinished(waiting.split(',')).catch(() => false))) refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  const attentionCount = useMemo(() => captures.filter((c) => needsAttention(inboxState(c))).length, [captures]);

  return <Ctx.Provider value={{ captures, loading, error, attentionCount, refresh, drop }}>{children}</Ctx.Provider>;
}

export function useInbox() {
  return useContext(Ctx);
}
