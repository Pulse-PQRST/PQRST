// 검토 상세(5-2·5-3·5-4) 화면 상태 — 후보를 고르는 초안(Draft)과 /confirm 저장
//   후보 행 → Draft → Selection(/confirm 본문). 직접 입력은 manualDraft
import { type ReactNode, useEffect, useState } from 'react';

import { t } from '@/i18n';
import { errorMessage } from '@/lib/errors';
import { genderLabel, type Grammar } from '@/lib/grammar';
import { resyncNotifications } from '@/lib/notifications';
import { type Candidate, type Capture, type ConfirmItem, confirm, type Selection, type SenseDetails } from '@/lib/review';
import { suggestedTag, type Tag, tagRef } from '@/lib/tags';
import { dots, shownReading } from '@/lib/text-match';

export interface SenseDraft {
  key: string;
  meaning: string;
  index: number | null;
  matched: string | null;
  inContext: boolean;
  checked: boolean;
  // 뜻 단위 정보(난이도·문법·읽기·팁). 직접 입력이면 /define 결과
  cefr: string | null;
  grammar: Grammar | null;
  reading: string | null;
  tip: string | null;
  details?: SenseDetails | null;
  /** 검토에서 뜻 글자를 고쳤는지 — 고치면 기존 뜻 매칭은 풀리고 새 뜻으로 (candidates.edited) */
  edited?: boolean;
}

export interface Draft {
  key: string;
  candidateId: string | null;
  checked: boolean;
  expanded: boolean;
  expression: string;
  baseForm: string | null;
  pos: string | null;
  isEasy: boolean;
  contextSentence: string | null;
  senses: SenseDraft[];
  /** 붙일 태그. 제안이 없고 손대지 않았으면 null (서버가 저장 뒤에 고른다) */
  tags: Tag[] | null;
}

/** 후보 편집에서 고를 수 있는 품사 — 이름은 t.lang.pos */
const POS_OPTIONS = ['noun', 'verb', 'adjective', 'adverb', 'phrase', 'idiom', 'preposition', 'conjunction', 'pronoun'];
const POS_KO: Record<string, string> = Object.fromEntries(POS_OPTIONS.map((k) => [k, t.lang.pos[k]]));

/** 표현 아래 줄: 읽는 법 · 품사(성) · 뜻. 뜻이 여럿이면 뜻 앞에 번호를 붙인다 */
export function draftLine(d: Draft, sense: SenseDraft | null | undefined): string {
  const pos = d.pos ? (POS_KO[d.pos.toLowerCase()] ?? d.pos) : null;
  // 성은 뜻마다 다를 수 있어서(el capital / la capital) 그 뜻의 grammar.gender
  const g = genderLabel(sense?.grammar, true);
  return dots([
    shownReading(sense?.reading, d.baseForm ?? d.expression),
    pos ? `${pos}${g ? `(${g})` : ''}` : null,
    sense ? `${d.senses.length > 1 ? `${(sense.index ?? 0) + 1}. ` : ''}${sense.meaning}` : null,
  ]);
}

export function toDraft(c: Candidate): Draft {
  return {
    key: c.id,
    candidateId: c.id,
    checked: c.recommended,
    expanded: false,
    expression: c.expression,
    baseForm: c.base_form,
    pos: c.pos,
    isEasy: c.is_easy,
    contextSentence: c.context_sentence,
    senses: c.senses.map((s, i) => ({
      key: `${c.id}:${i}`,
      meaning: s.meaning,
      index: i,
      matched: s.matched_sense_id,
      inContext: s.in_context,
      // 추천 뜻(문맥 뜻)만 기본 체크. 문맥 뜻이 없으면 첫 뜻
      checked: c.senses.some((x) => x.in_context) ? s.in_context : i === 0,
      cefr: s.cefr ?? null,
      grammar: s.grammar ?? null,
      reading: s.reading ?? null,
      tip: s.tip ?? null,
    })),
    tags: c.tags?.map(suggestedTag) ?? null,
  };
}

export function toSelection(d: Draft): Selection {
  return {
    candidate_id: d.candidateId,
    expression: d.expression,
    base_form: d.baseForm,
    context_sentence: d.contextSentence,
    edited: d.senses.some((s) => s.checked && s.edited),
    tags: d.tags?.map(tagRef) ?? null,
    senses: d.senses
      .filter((s) => s.checked)
      .map((s) => ({ meaning: s.meaning, index: s.index, matched_sense_id: s.matched, details: s.details ?? null })),
  };
}

export function manualDraft(
  expression: string,
  meaning: string,
  /** 그 표현이 나온 문장 하나 (lib/sentences.ts sentenceWith). 없으면 문맥 없이 */
  sentence: string | null,
  details: SenseDetails | null,
  baseForm: string | null,
): Draft {
  const key = `manual:${Date.now()}`;
  return {
    key,
    candidateId: null,
    checked: true,
    expanded: false,
    expression,
    baseForm,
    pos: details?.pos ?? null,
    isEasy: false,
    contextSentence: sentence,
    senses: [
      {
        key: `${key}:0`,
        meaning,
        index: null,
        matched: null,
        inContext: true,
        checked: true,
        cefr: details?.cefr ?? null,
        grammar: details?.grammar ?? null,
        reading: details?.reading ?? null,
        tip: details?.tip ?? null,
        details,
      },
    ],
    tags: details?.tags?.map(suggestedTag) ?? null,
  };
}

export type CloseFn = (o?: { reviewed?: boolean; saved?: number; dismissed?: boolean }) => void;

/** 상단 바. busy면 '삭제'를 막는다 (저장하는 중) */
export type CaptureTop = (busy?: boolean) => ReactNode;

export interface OutcomeProps {
  capture: Capture;
  top: CaptureTop;
  onClose: CloseFn;
  /** 이 화면을 닫는 중. 다시 누르지 못하게 */
  leaving: boolean;
  /** 직접 적은 표현·뜻이 있는지 알린다. 있으면 나가기 전에 묻는다 */
  onDirty: (dirty: boolean) => void;
}

/** 저장하지 않은 직접 입력·고친 뜻이 있는 동안 부모에 알린다. 저장하는 중이거나 화면이 바뀌면 푼다 */
export function useDirty(dirty: boolean, onDirty: (dirty: boolean) => void) {
  useEffect(() => {
    if (!dirty) return;
    onDirty(true);
    return () => onDirty(false);
  }, [dirty, onDirty]);
}

/** /confirm — 이미 있던 표현이 섞이면 result로 7-2 안내, 아니면 바로 목록으로 */
export function useConfirmSave(captureId: string, onClose: CloseFn) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [result, setResult] = useState<ConfirmItem[] | null>(null);
  const save = async (selections: Selection[]) => {
    setSaving(true);
    setSaveError(null);
    try {
      const items = await confirm(captureId, selections);
      resyncNotifications();
      if (items.some((i) => i.outcome !== 'new')) setResult(items);
      else onClose({ saved: items.length });
    } catch (e) {
      setSaveError(errorMessage(e, t.errors.saveFailedRetry));
    } finally {
      setSaving(false);
    }
  };
  return { save, saving, saveError, result };
}
