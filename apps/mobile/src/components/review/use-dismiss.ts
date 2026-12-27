import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { TOAST_ACTION_MS, useToast } from '@/components/ui';
import { t } from '@/i18n';
import { dismiss, undismiss } from '@/lib/review';

/**
 * 검토 목록에서 지우기. 바로 숨기고, '되돌리기' 토스트가 사라진 뒤에 서버에 반영한다
 *   화면을 떠나거나 앱을 내리면 바로 보낸다 (그대로 끄면 되살아난다). 보낸 뒤에 되돌리면 서버에서도 되살린다
 * hidden: 목록에서 뺄 id
 */
export function useDismiss(refresh: () => Promise<void>) {
  const toast = useToast();
  const [hidden, setHidden] = useState<string[]>([]);
  /** 아직 보내지 않은 삭제 */
  const waiting = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  /** 보낸 삭제 */
  const sent = useRef<Record<string, Promise<void>>>({});

  const unhide = (id: string) => setHidden((h) => h.filter((x) => x !== id));
  /** 기다리던 삭제를 거둔다. 이미 보냈으면 false */
  const cancel = (id: string) => {
    const timer = waiting.current[id];
    clearTimeout(timer);
    delete waiting.current[id];
    return !!timer;
  };
  const send = (id: string) => {
    cancel(id);
    sent.current[id] = dismiss(id)
      .catch(() => {
        unhide(id);
        toast.show(t.errors.deleteFailed, 'error');
      })
      .then(refresh);
  };
  const undo = async (id: string) => {
    if (!cancel(id)) {
      await sent.current[id];
      await undismiss(id).catch(() => toast.show(t.errors.saveFailed, 'error'));
      await refresh();
    }
    unhide(id);
  };

  const flush = useRef(() => {});
  useEffect(() => {
    flush.current = () => Object.keys(waiting.current).forEach(send);
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s !== 'active' && flush.current());
    return () => {
      sub.remove();
      flush.current();
    };
  }, []);

  const remove = (id: string) => {
    setHidden((h) => [...h, id]);
    waiting.current[id] = setTimeout(() => send(id), TOAST_ACTION_MS + 400);
    toast.show(t.review.deleted, 'success', { label: t.common.undo, onPress: () => undo(id) });
  };
  return { hidden, remove };
}
