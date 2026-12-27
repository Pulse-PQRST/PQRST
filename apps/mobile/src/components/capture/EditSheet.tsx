// 검토에서 표현과 뜻 고치기 — 뜻만 고치면 그 글자만 바뀐다. 표현을 고치면 /define이 뜻과 읽는 법을 새로 찾고, 못 찾으면 적힌 뜻으로 저장한다
import { useRef, useState } from 'react';

import { Button, Input, Sheet, T } from '@/components/ui';
import { t } from '@/i18n';
import type { EditedWord } from '@/lib/review';

export interface EditTarget {
  word: string;
  meaning: string;
  /** 뜻이 여럿인 후보. 표현을 고치면 하나만 남는다고 알린다 */
  multi: boolean;
}

export function EditSheet({
  target,
  find,
  onClose,
  onMeaning,
  onWord,
}: {
  /** null이면 닫힘 */
  target: EditTarget | null;
  /** 고친 표현의 뜻 찾기. meaning은 사용자가 뜻도 고쳤을 때만 */
  find: (word: string, meaning: string | null) => Promise<EditedWord | 'merged' | null>;
  onClose: () => void;
  onMeaning: (meaning: string) => void;
  onWord: (word: string, meaning: string, found: EditedWord | null) => void;
}) {
  const [word, setWord] = useState('');
  const [meaning, setMeaning] = useState('');
  const [phase, setPhase] = useState<'input' | 'finding' | 'notFound'>('input');
  const [shownFor, setShownFor] = useState<EditTarget | null>(null);
  /** 마지막 요청 번호. 찾는 동안 닫거나 글자를 바꾸면 늦게 온 뜻을 버린다 */
  const request = useRef(0);
  if (shownFor !== target) {
    setShownFor(target);
    // 닫히는 동안에는 적은 글자를 그대로 둔다
    if (target) {
      setWord(target.word);
      setMeaning(target.meaning);
      setPhase('input');
    }
  }
  const w = word.trim();
  const m = meaning.trim();
  const newWord = !!target && w !== target.word;
  // 표현을 고치면 뜻은 비워 두어도 찾아 준다
  const ready = !!w && (!!m || (newWord && phase !== 'notFound'));

  const close = () => {
    request.current++;
    onClose();
  };
  const submit = async () => {
    if (!target || !ready || phase === 'finding') return;
    if (!newWord) return onMeaning(m);
    if (phase === 'notFound') return onWord(w, m, null);
    setPhase('finding');
    const mine = ++request.current;
    const found = await find(w, m && m !== target.meaning ? m : null);
    if (mine !== request.current || found === 'merged') return;
    if (found) onWord(w, m, found);
    else setPhase('notFound');
  };
  const typed = (set: (v: string) => void) => (v: string) => {
    request.current++;
    set(v);
    if (phase === 'finding') setPhase('input');
  };

  return (
    <Sheet visible={target !== null} onClose={close} title={t.capture.editCandidate.title}>
      <Input
        value={word}
        onChangeText={(v) => {
          typed(setWord)(v);
          setPhase('input');
        }}
        placeholder={t.capture.manual.expressionPlaceholder}
        accessibilityLabel={t.capture.editCandidate.word}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={100}
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <Input
        value={meaning}
        onChangeText={typed(setMeaning)}
        placeholder={t.capture.editCandidate.meaning}
        accessibilityLabel={t.capture.editCandidate.meaning}
        maxLength={200}
        onSubmitEditing={submit}
      />
      <T v="caption">
        {phase === 'finding'
          ? t.capture.manual.defining
          : phase === 'notFound'
            ? t.capture.editCandidate.notFound
            : newWord
              ? t.capture.editCandidate.wordNote(!!target?.multi)
              : t.capture.editCandidate.meaningNote}
      </T>
      <Button title={t.common.save} loading={phase === 'finding'} disabled={!ready} onPress={submit} />
    </Sheet>
  );
}
