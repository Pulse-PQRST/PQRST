// 인터넷 연결 상태 — 서버 요청이 연결 문제로 실패하면 끊김, 다시 되면 연결됨 (화면 위 띠: components/ui.tsx OfflineBand)
//   기기의 네트워크 상태는 안 본다: 새 네이티브 모듈이 필요하고, 와이파이가 잡혀도 인터넷이 안 되는 곳이 있다
//   React Native를 import하지 않음 (connection.test.ts가 node로 바로 읽음)

/** 끊긴 동안 다시 확인하는 간격 */
const PROBE_MS = 5000;
/** 신호는 있는데 응답이 없는 곳에서 확인을 끝내는 시간 */
const PROBE_TIMEOUT_MS = 8000;

let offline = false;
let probing = false;
/** 지금까지 받은 응답 수. 확인하는 사이 다른 요청이 성공했으면 늦은 확인 실패는 무시한다 */
let answered = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let probe: ((signal: AbortSignal) => Promise<unknown>) | null = null;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (next === offline) return;
  offline = next;
  if (timer) clearInterval(timer);
  timer = next ? setInterval(check, PROBE_MS) : null;
  listeners.forEach((l) => l());
}

/** 서버에 작은 요청을 보내 연결을 확인한다 */
async function check() {
  if (!probe || probing) return;
  probing = true;
  const before = answered;
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), PROBE_TIMEOUT_MS);
  try {
    await probe(abort.signal);
    set(false);
  } catch {
    if (answered === before) set(true);
  } finally {
    clearTimeout(timeout);
    probing = false;
  }
}

/** supabase.ts가 한 번 정한다 */
export function setProbe(fn: (signal: AbortSignal) => Promise<unknown>) {
  probe = fn;
}

/**
 * fetch를 감싸 결과를 본다. 응답이 오면(오류 응답이어도) 연결된 것.
 * 실패하면 작은 요청으로 한 번 더 확인한 뒤에만 끊긴 것으로 친다 (사진 파일을 못 읽는 등 연결과 상관없는 실패가 있다)
 */
export function trackFetch(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    try {
      const res = await base(input, init);
      answered += 1;
      set(false);
      return res;
    } catch (e) {
      if (!init?.signal?.aborted) check();
      throw e;
    }
  };
}

/** 서버에 보내는 요청은 모두 이걸로 */
export const trackedFetch = trackFetch((input, init) => fetch(input, init));

export const isOffline = () => offline;
export function subscribeConnection(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 연결 문제로 난 오류인지. supabase-js는 fetch 오류를 이름이나 글로만 남긴다 */
export function isNetworkError(e: unknown): boolean {
  const { name = '', message = '', status } =
    typeof e === 'string' ? { message: e } : ((e ?? {}) as { name?: string; message?: string; status?: number });
  // auth-js는 서버 오류(500번대)도 이 이름으로 준다. 연결이 안 된 것은 status가 0이다
  if (name === 'AuthRetryableFetchError') return !status;
  if (name === 'FunctionsFetchError') return true;
  return /network request failed|failed to fetch|fetch failed|load failed|networkerror|failed to send a request to the edge function/i.test(message);
}
