// 확인 창 하나 — 앱 디자인의 팝업(components/AskHost.tsx)으로 띄운다. iOS·Android·웹이 같은 모양
//   어디서든 await ask(...)로 부르고, 루트의 AskHost가 그린다. 겹쳐 부르면 차례대로 하나씩
//   React Native를 import하지 않음 (ask.test.ts가 node로 바로 읽음)

export interface AskRequest {
  id: number;
  title: string;
  message: string;
  ok: string;
  /** 되돌릴 수 없는 일 — 확인 버튼을 빨갛게 */
  destructive: boolean;
  /** 취소 버튼 글자. undefined면 '취소', null이면 버튼 하나짜리 안내 */
  cancel: string | null | undefined;
  /** null = 버튼을 누르지 않고 닫음 (Android 뒤로) */
  answer: (yes: boolean | null) => void;
}

let queue: AskRequest[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function push(req: Omit<AskRequest, 'id' | 'answer'>): Promise<boolean | null> {
  return new Promise((resolve) => {
    const id = ++seq;
    const answer = (yes: boolean | null) => {
      if (!queue.some((r) => r.id === id)) return; // 버튼을 두 번 눌러도 한 번만
      queue = queue.filter((r) => r.id !== id);
      emit();
      resolve(yes);
    };
    queue = [...queue, { ...req, id, answer }];
    emit();
  });
}

/** 확인을 누르면 true, 취소면 false, Android 뒤로 버튼이면 null (둘째 버튼도 무언가를 하는 창에서만 false와 구별한다) */
export function ask(
  title: string,
  message: string,
  ok: string,
  opts: { destructive?: boolean; cancel?: string } = {},
): Promise<boolean | null> {
  return push({ title, message, ok, destructive: !!opts.destructive, cancel: opts.cancel });
}

/** 버튼 하나짜리 안내 */
export async function tell(title: string, message: string, ok: string): Promise<void> {
  await push({ title, message, ok, destructive: false, cancel: null });
}

// AskHost용
export const currentAsk = (): AskRequest | null => queue[0] ?? null;
export function subscribeAsk(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
