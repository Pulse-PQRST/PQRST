// 5-4 직접 입력 — 숨긴 쉬운 단어에서 먼저 찾고, 없으면 /define이 뜻을 채운다(고칠 수 있음). 실패하면 뜻을 직접 적는다
import { useState } from 'react';

import { Button, Input, Sheet, T } from '@/components/ui';
import { defineExpression, type SenseDetails } from '@/lib/review';

import type { Draft } from './model';

/** 5-4 직접 입력 — 숨긴 표현에서 먼저 찾고, 없으면 /define이 뜻을 채움(고칠 수 있음). 실패하면 뜻을 직접 적는다 */
export function ManualSheet({
  visible,
  onClose,
  hidden,
  sentence,
  lang,
  onReveal,
  onAdd,
}: {
  visible: boolean;
  onClose: () => void;
  hidden: Draft[];
  sentence: string | null;
  lang: string;
  onReveal: (key: string) => void;
  onAdd: (expr: string, meaning: string, details: SenseDetails | null, baseForm: string | null) => void;
}) {
  const [expr, setExpr] = useState('');
  const [meaning, setMeaning] = useState('');
  const [phase, setPhase] = useState<'input' | 'defining' | 'defined' | 'manual'>('input');
  const [defined, setDefined] = useState<{ meaning: string; details: SenseDetails; baseForm: string | null } | null>(null);

  const reset = () => {
    setExpr('');
    setMeaning('');
    setPhase('input');
    setDefined(null);
  };

  const submit = async () => {
    const q = expr.trim();
    if (!q) return;
    if (phase === 'input') {
      const lq = q.toLowerCase();
      const hit = hidden.find((d) => d.expression.toLowerCase() === lq || (d.baseForm ?? '').toLowerCase() === lq);
      if (hit) {
        onReveal(hit.key);
        return reset();
      }
      setPhase('defining');
      const r = await defineExpression(q, sentence, lang).catch(() => null);
      if (r) {
        setDefined({ meaning: r.meaning, details: r.details, baseForm: r.base_form });
        setMeaning(r.meaning);
        setPhase('defined');
      } else {
        setPhase('manual');
      }
      return;
    }
    if (!meaning.trim()) return;
    // AI가 채운 뜻을 고쳤으면 난이도·문법은 그대로 두고 팁만 버림
    const details = defined ? { ...defined.details, tip: meaning.trim() === defined.meaning ? defined.details.tip : null } : null;
    onAdd(q, meaning.trim(), details, defined?.baseForm ?? null);
    reset();
  };

  const needMeaning = phase === 'defined' || phase === 'manual';
  return (
    <Sheet
      visible={visible}
      onClose={() => {
        reset();
        onClose();
      }}
      title="직접 입력"
    >
      <Input
        value={expr}
        onChangeText={(t) => {
          setExpr(t);
          setPhase('input');
          setDefined(null);
        }}
        placeholder="저장할 표현"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        returnKeyType="next"
        onSubmitEditing={submit}
      />
      {needMeaning && (
        <Input value={meaning} onChangeText={setMeaning} placeholder="뜻 (예: 역할)" autoFocus={phase === 'manual'} onSubmitEditing={submit} />
      )}
      <T v="caption">
        {phase === 'defining'
          ? '뜻을 찾고 있어요…'
          : phase === 'defined'
            ? `뜻을 채웠어요 · 고칠 수 있어요${sentence ? ' (원문이 문맥으로 저장돼요)' : ''}`
            : phase === 'manual'
              ? `뜻을 찾지 못했어요. 뜻을 적어 주세요${sentence ? ' (원문이 문맥으로 저장돼요)' : ''}`
              : '후보에 없는 표현을 적어 주세요'}
      </T>
      <Button
        title="추가"
        loading={phase === 'defining'}
        disabled={!expr.trim() || (needMeaning && !meaning.trim())}
        onPress={submit}
      />
    </Sheet>
  );
}
