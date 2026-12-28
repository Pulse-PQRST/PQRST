import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { TOAST_ACTION_MS, useToast } from '@/components/ui';
import { t } from '@/i18n';
import { useInbox } from '@/lib/inbox';
import { dismiss } from '@/lib/review';

/**
 * 검토 목록에서 지우기. 바로 숨기고, '되돌리기' 토스트가 사라진 뒤에 서버에서 지운다. 서버에서 지운 것은 되돌릴 수 없다
 *   화면을 떠나거나 앱을 내리면 바로 지우고 '되돌리기'도 내린다 (그대로 끄면 되살아난다)
 * hidden: 목록에서 뺄 id
 */
export function useDismiss() {
  const { refresh, drop } = useInbox();
  const toast = useToast();
  const [hidden, setHidden] = useState<string[]>([]);
  /** 아직 보내지 않은 삭제 */
  const waiting = useRef<Record<string, { timer: ReturnType<typeof setTimeout>; toast: number }>>({});

  const unhide = (id: string) => setHidden((h) => h.filter((x) => x !== id));
  /** 기다리던 삭제를 거둔다. 이미 보냈으면 false */
  const cancel = (id: string) => {
    const w = waiting.current[id];
    if (!w) return false;
    clearTimeout(w.timer);
    toast.hide(w.toast);
    delete waiting.current[id];
    return true;
  };
  const send = (id: string) => {
    cancel(id);
    dismiss(id)
      // 목록을 새로 받지 못해도 지운 글이 다시 나타나지 않게
      .then(() => drop(id))
      .catch(() => {
        unhide(id);
        toast.show(t.errors.deleteFailed, 'error');
      })
      .then(refresh);
  };
  const undo = (id: string) => {
    if (cancel(id)) unhide(id);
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
    waiting.current[id] = {
      timer: setTimeout(() => send(id), TOAST_ACTION_MS + 400),
      toast: toast.show(t.review.deleted, 'success', { label: t.common.undo, onPress: () => undo(id) }),
    };
  };
  return { hidden, remove };
}
