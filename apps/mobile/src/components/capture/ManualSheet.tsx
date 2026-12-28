// 5-4 직접 입력 — 이미 있는 후보(숨긴 쉬운 단어도)에서 먼저 찾고, 없으면 /define이 뜻을 채운다(고칠 수 있음). 실패하면 뜻을 직접 적는다
import { useRef, useState } from 'react';

import { Button, Input, Sheet, T } from '@/components/ui';
import { t } from '@/i18n';
import { defineExpression, type SenseDetails } from '@/lib/review';
import { bareExpression, fold, sameText } from '@/lib/text-match';

import { type Draft, manualDraft } from './model';

/** 5-4 직접 입력 — 이미 있는 후보에서 먼저 찾고, 없으면 /define이 뜻을 채움(고칠 수 있음). 실패하면 뜻을 직접 적는다 */
export function ManualSheet({
  visible,
  onClose,
  drafts,
  noCandidates,
  sentenceOf,
  source,
  lang,
  onPick,
  onAdd,
}: {
  visible: boolean;
  onClose: () => void;
  /** 이미 있는 후보. 같은 표현을 적으면 새로 만들지 않고 그것을 고른다 */
  drafts: Draft[];
  /** 분석에 실패해 후보가 없는 화면. 안내에서 '후보'를 말하지 않는다 */
  noCandidates?: boolean;
  /** 원문에서 그 표현이 나온 문장. 문맥으로 저장된다 */
  sentenceOf: (expr: string) => string | null;
  /** 원문 전체 */
  source: string | null;
  lang: string;
  onPick: (key: string) => void;
  onAdd: (draft: Draft) => void;
}) {
  const [expr, setExpr] = useState('');
  const [meaning, setMeaning] = useState('');
  const [phase, setPhase] = useState<'input' | 'defining' | 'defined' | 'manual'>('input');
  const [defined, setDefined] = useState<{ meaning: string; details: SenseDetails; baseForm: string | null } | null>(null);

  /** 오타를 바로잡아 입력칸의 표현을 바꿨는지 */
  const [corrected, setCorrected] = useState(false);

  /** 마지막 요청 번호. 찾는 동안 표현을 바꾸거나 닫으면 늦게 온 뜻을 버린다 */
  const request = useRef(0);

  const reset = () => {
    request.current++;
    setExpr('');
    setMeaning('');
    setPhase('input');
    setDefined(null);
    setCorrected(false);
  };

  /** 이미 있는 후보면 그것을 고르고 닫는다 */
  const pickExisting = (q: string): boolean => {
    const lq = fold(q);
    const hit = drafts.find((d) => fold(bareExpression(d.expression)) === lq || fold(bareExpression(d.baseForm ?? '')) === lq);
    if (!hit) return false;
    onPick(hit.key);
    reset();
    return true;
  };

  const submit = async () => {
    const q = bareExpression(expr);
    if (!q || phase === 'defining') return;
    if (phase === 'input') {
      if (pickExisting(q)) return;
      setExpr(q);
      setPhase('defining');
      const mine = ++request.current;
      const r = await defineExpression(q, sentenceOf(q) ?? source, lang).catch(() => null);
      if (mine !== request.current) return;
      if (r) {
        if (r.expression !== q) {
          // 오타를 고쳤더니 원문에서 이미 찾은 표현일 수 있다
          if (pickExisting(r.expression)) return;
          setExpr(r.expression);
          setCorrected(fold(r.expression) !== fold(q));
        }
        // 후보와 기본형이 같은 다른 꼴이면(harder와 hardest) 한 표현에 같은 뜻이 둘 저장되지 않게 그 후보를 고른다
        if (r.base_form && pickExisting(r.base_form)) return;
        setDefined({ meaning: r.meaning, details: r.details, baseForm: r.base_form === r.expression ? null : r.base_form });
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
    onAdd(manualDraft(q, meaning.trim(), sentenceOf(q), details, defined?.baseForm ?? null));
    reset();
  };

  /** 문장도 저장되는지. 표현 그 자체인 문장은 서버가 문맥으로 남기지 않는다 (confirm.ts contextOf) */
  const sentence = sentenceOf(expr);
  const withSentence = !!sentence && !sameText(sentence, defined?.baseForm ?? expr);
  const needMeaning = phase === 'defined' || phase === 'manual';
  return (
    <Sheet
      visible={visible}
      onClose={() => {
        reset();
        onClose();
      }}
      title={t.capture.manual.title}
    >
      <Input
        value={expr}
        onChangeText={(v) => {
          request.current++;
          setExpr(v);
          if (defined) setMeaning(''); // 앞 표현에서 찾은 뜻
          setPhase('input');
          setDefined(null);
          setCorrected(false);
        }}
        placeholder={t.capture.manual.expressionPlaceholder}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        maxLength={200}
        returnKeyType="next"
        onSubmitEditing={submit}
      />
      {needMeaning && (
        <Input value={meaning} onChangeText={setMeaning} placeholder={t.capture.manual.meaningPlaceholder} maxLength={200} autoFocus={phase === 'manual'} onSubmitEditing={submit} />
      )}
      <T v="caption">
        {phase === 'defining'
          ? t.capture.manual.defining
          : phase === 'defined'
            ? `${corrected ? `${t.capture.manual.corrected} ` : ''}${t.capture.manual.defined(withSentence)}`
            : phase === 'manual'
              ? t.capture.manual.notDefined(withSentence)
              : noCandidates
                ? t.capture.manual.promptNoCandidates
                : t.capture.manual.prompt}
      </T>
      <Button
        title={t.common.add}
        loading={phase === 'defining'}
        disabled={!expr.trim() || (needMeaning && !meaning.trim())}
        onPress={submit}
      />
    </Sheet>
  );
}
